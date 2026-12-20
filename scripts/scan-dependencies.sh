#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 dugcanlift
# Exit 1 if the repo pulls in third-party dependencies (dugcanlift's no-dependency rule): package/build manifests,
# vendored or binary libraries, git submodules, and any CI action not provided by GitHub.
# Exit 2 if the scan could not run.
# Usage: scan-dependencies.sh [repo-dir]
set -uo pipefail
. "$(dirname "$0")/lib-scan.sh"
scan_init "${1:-.}"
hits="$(git ls-files -z -co --exclude-standard | tr '\0' '\n' | grep -E \
  '(^|/)(pom\.xml|build\.gradle(\.kts)?|settings\.gradle(\.kts)?|gradlew(\.bat)?|package-lock\.json|yarn\.lock|requirements\.txt|pyproject\.toml|Pipfile(\.lock)?|poetry\.lock|Cargo\.(toml|lock)|go\.(mod|sum)|Package\.swift|Podfile|Gemfile|\.gitmodules)$|(^|/)(libs?|vendor|node_modules)/|\.(jar|aar|so|dylib|dll)$|(^|/)gradle/wrapper/' \
  | sed 's/$/: third-party dependency file/')"$'\n'
# package.json is allowed only to say the files are ES modules; any dependency block is not
scan_grep -nE -e '"[A-Za-z]*[Dd]ependencies"'
hits+="$(printf '%s' "$OUT" | grep -E '(^|/)package\.json:' | sed 's/$/  <- dependency in package.json/')"$'\n'
scan_grep -nE -e '^[[:space:]-]*uses:'
hits+="$(printf '%s' "$OUT" | grep -E '^\.github/workflows/' | grep -vE 'uses:[[:space:]]*(actions|github)/|uses:[[:space:]]*\./' | sed 's/$/  <- action not provided by GitHub/')"$'\n'
scan_finish "$hits"
