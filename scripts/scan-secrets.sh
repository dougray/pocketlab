#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 dugcanlift
# Exit 1 (file:line only, never the secret) if files look like they hold secrets; exit 2 if the scan could not run.
# Usage: scan-secrets.sh [repo-dir]
set -uo pipefail
. "$(dirname "$0")/lib-scan.sh"
scan_init "${1:-.}"
Q='["'"'"']?'
hits=""
scan_grep -noE -e '-----BEGIN [A-Z ]*PRIVATE KEY-----'; hits+="$OUT"
scan_grep -noE -e '^androx-identity v[0-9]+$'; hits+="$OUT"
scan_grep -noEi -e "(key|token|secret|passw(or)?d)[A-Za-z_]*${Q}[[:space:]]*[=:][[:space:]]*${Q}[A-Za-z0-9+/=_-]{20,}"; hits+="$OUT"
scan_grep -noE -e 'ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}'; hits+="$OUT"
scan_finish "$(printf '%s' "$hits" | awk -F: 'NF>=2 {print $1 ":" $2 ": possible secret"}')"
