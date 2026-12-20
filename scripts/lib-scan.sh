#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 dugcanlift
# Shared helpers for the scan-*.sh scripts. Source this; do not run it.
# Exit codes used by the scans: 0 clean, 1 findings, 2 the scan could not run.

scan_init() { # <repo-dir>
  cd "$1" 2>/dev/null || { echo "scan: cannot enter $1" >&2; exit 2; }
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "scan: $1 is not a git work tree" >&2; exit 2; }
}

# scan_grep <grep args>: greps every tracked or untracked-but-not-ignored file
# (NUL-separated, so any filename works; binary files are scanned as text).
# Matching lines are left in $OUT as file:line:text. A grep error ends the scan with exit 2.
scan_grep() {
  local f out rc
  OUT=""
  while IFS= read -r -d '' f; do
    [ -f "$f" ] || continue
    out="$(grep -aHn "$@" -- "$f" 2>/dev/null)"; rc=$?
    if [ "$rc" -eq 0 ]; then
      OUT+="$out"$'\n'
    elif [ "$rc" -ge 2 ]; then
      echo "scan: grep failed on $f" >&2; exit 2
    fi
  done < <(git ls-files -z -co --exclude-standard)
}

# scan_finish <findings>: print them and exit 1, or exit 0 when empty.
scan_finish() {
  local findings
  findings="$(printf '%s\n' "$1" | sed '/^$/d')"
  if [ -n "$findings" ]; then printf '%s\n' "$findings"; exit 1; fi
  exit 0
}
