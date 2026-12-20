#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 dugcanlift
# Exit 1 on emails, public IPv4/IPv6 addresses, MAC addresses and tailnet names; exit 2 if the scan could not run.
# Allowed exact matches: 127.0.0.1, 0.0.0.0, anything in 192.0.2.0/24 (reserved for documentation: the pretend network), noreply@anthropic.com, anything@example.invalid.
# Usage: scan-identifiers.sh [repo-dir]
set -uo pipefail
. "$(dirname "$0")/lib-scan.sh"
scan_init "${1:-.}"
hits=""
scan_grep -noE -e '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
hits+="$(printf '%s' "$OUT" | grep -vE ':noreply@anthropic\.com$|@example\.invalid$')"$'\n'
scan_grep -noE -e '([0-9]{1,3}\.){3}[0-9]{1,3}'
hits+="$(printf '%s' "$OUT" | grep -vE ':(127\.0\.0\.1|0\.0\.0\.0|192\.0\.2\.[0-9]{1,3})$')"$'\n'
scan_grep -noE -e '([0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|([0-9A-Fa-f]{1,4}:){1,7}:([0-9A-Fa-f]{1,4})?'
# compressed image data is random enough to look like a short IPv6 address, so PNGs are skipped for this one pattern
hits+="$(printf '%s' "$OUT" | grep -avE '^[^:]+\.png:')"$'\n'
scan_grep -noE -e '([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}'; hits+="$OUT"
scan_grep -noEi -e '[A-Za-z0-9-]+\.ts\.net'; hits+="$OUT"
scan_finish "$hits"
