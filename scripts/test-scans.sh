#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 dugcanlift
# Tests for the home-grown scans: dirty repos must fail, a clean repo must pass.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
fail=0

mkrepo() {
  d="$(mktemp -d)"
  git -C "$d" init -q
  echo "# clean project" > "$d/README.md"
  echo "$d"
}

expect() { # name expected_exit script repo
  "$here/$3" "$4" >/dev/null 2>&1
  code=$?
  if [ "$code" -eq "$2" ]; then echo "PASS $1"; else echo "FAIL $1: exit $code, wanted $2"; fail=1; fi
}

clean="$(mkrepo)"
for s in scan-secrets.sh scan-identifiers.sh scan-dependencies.sh; do
  expect "clean repo passes $s" 0 "$s" "$clean"
done

r="$(mkrepo)"; printf 'contact: %s%s%s\n' "someone" "@" "example.org" > "$r/notes.txt"
expect "email caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'server %s.%s.%s.%s\n' 203 0 113 7 > "$r/notes.txt"
expect "public ip caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'localhost is %s.%s.%s.%s\n' 127 0 0 1 > "$r/notes.txt"
expect "localhost ip allowed" 0 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'mac %s:%s:%s:%s:%s:%s\n' aa bb cc dd ee ff > "$r/notes.txt"
expect "mac caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'host my-box.tail1234.%s\n' "ts.net" > "$r/notes.txt"
expect "tailnet name caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf -- '-----BEGIN %s KEY-----\n' "PRIVATE" > "$r/k.pem"
expect "private key caught" 1 scan-secrets.sh "$r"

r="$(mkrepo)"; printf 'api_%s = "%s"\n' "token" "abcdefghijklmnopqrstuvwxyz012345" > "$r/c.txt"
expect "token assignment caught" 1 scan-secrets.sh "$r"

r="$(mkrepo)"; touch "$r/build.gradle"
expect "gradle file caught" 1 scan-dependencies.sh "$r"

r="$(mkrepo)"; mkdir "$r/lib"; touch "$r/lib/x.jar"
expect "jar caught" 1 scan-dependencies.sh "$r"


r="$(mkrepo)"; printf 'pretend server %s.%s.%s.%s\n' 192 0 2 10 > "$r/n.txt"
expect "documentation address allowed" 0 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'near miss %s.%s.%s.%s\n' 192 0 3 10 > "$r/n.txt"
expect "address next to the documentation range caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf '{"type": "module"}\n' > "$r/package.json"
expect "module-only package.json allowed" 0 scan-dependencies.sh "$r"

r="$(mkrepo)"; printf '{"devDependencies": {"x": "1"}}\n' > "$r/package.json"
expect "package.json with a dependency caught" 1 scan-dependencies.sh "$r"

r="$(mkrepo)"; printf 'PNG\0 bytes 1%s end\n' "::" > "$r/a.png"
expect "image bytes that look like an address allowed" 0 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'PNG\0 %s%s%s\n' "someone" "@" "example.org" > "$r/a.png"
expect "email inside an image still caught" 1 scan-identifiers.sh "$r"

# --- review findings: scans must not pass silently or miss obvious cases ---
r="$(mkrepo)"; printf 'addr fd7a:115c:a1e0:%s1\n' ":" > "$r/n.txt"
expect "ipv6 caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'host my-box.tail1234.%s\n' "TS.NET" > "$r/n.txt"
expect "uppercase tailnet caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'cc %s%s%s and %s%s%s\n' "ok" "@" "example.invalid" "real" "@" "example.org" > "$r/n.txt"
expect "real email beside allowed one caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf '127.0.0.1 and %s.%s.%s.%s\n' 203 0 113 7 > "$r/n.txt"
expect "public ip beside localhost caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'ip %s.%s.%s.%s\n' 200 0 0 0 > "$r/n.txt"
expect "address containing the all-zero allowance is still caught" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'contact %s%s%s\n' "someone" "@" "example.org" > "$r/notés.txt"
expect "non-ascii filename scanned" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'contact %s%s%s\n' "someone" "@" "example.org" > "$r/my notes.txt"
expect "filename with space scanned" 1 scan-identifiers.sh "$r"

r="$(mkrepo)"; printf 'androx-identity v1\nAAAA\nBBBB\n' > "$r/id.txt"
expect "androx identity file caught" 1 scan-secrets.sh "$r"

r="$(mkrepo)"; printf '{"api_%s": "%s"}\n' "key" "abcdefghijklmnopqrstuvwxyz012345" > "$r/c.json"
expect "json style key caught" 1 scan-secrets.sh "$r"

r="$(mkrepo)"; printf 'x = %s%s\n' "ghp_" "abcdefghijklmnopqrstuvwxyz0123456789" > "$r/c.txt"
expect "github token caught" 1 scan-secrets.sh "$r"

r="$(mkrepo)"; printf 'a\0b -----BEGIN %s KEY-----\n' "PRIVATE" > "$r/bin.dat"
expect "private key inside binary-looking file caught" 1 scan-secrets.sh "$r"

r="$(mkrepo)"; mkdir -p "$r/.github/workflows"; printf 'steps:\n  - uses: %s/%s@v1\n' "some-org" "some-action" > "$r/.github/workflows/ci.yml"
expect "third-party action caught" 1 scan-dependencies.sh "$r"

r="$(mkrepo)"; mkdir -p "$r/.github/workflows"; printf 'steps:\n  - uses: actions/checkout@v4\n  - uses: github/codeql-action/init@v3\n' > "$r/.github/workflows/ci.yml"
expect "github-provided actions allowed" 0 scan-dependencies.sh "$r"

r="$(mkrepo)"; mkdir "$r/libs"; touch "$r/libs/x.aar"
expect "aar in libs caught" 1 scan-dependencies.sh "$r"

r="$(mkrepo)"; touch "$r/.gitmodules"
expect "gitmodules caught" 1 scan-dependencies.sh "$r"

for s in scan-secrets.sh scan-identifiers.sh scan-dependencies.sh; do
  expect "$s: missing folder is exit 2, not a pass" 2 "$s" "/nonexistent/pocketlab-test-dir"
  nogit="$(mktemp -d)"; printf 'contact %s%s%s\n' "someone" "@" "example.org" > "$nogit/n.txt"
  expect "$s: non-git folder is exit 2, not a pass" 2 "$s" "$nogit"
done

exit $fail
