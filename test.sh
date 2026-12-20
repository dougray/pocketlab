#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 dugcanlift
# Every test, with Node's built-in runner. Nothing is installed.
set -euo pipefail
cd "$(dirname "$0")"
exec node --test "tests/*.test.js"
