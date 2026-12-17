#!/usr/bin/env bash
# What CI runs, in one go and on one build: types, lint and format; the unit and site tests; the
# build, into a folder of its own; and the browser tests against that build. About 10 minutes on a
# 4-core, 8 GB laptop.
set -euo pipefail

dist="$(mktemp -d "${TMPDIR:-/tmp}/etd-verify-XXXXXX")"
trap 'rm -rf "$dist"' EXIT

step() { printf '\n== %s\n' "$*"; }

step "npm run check"
npm run -s check
step "npm run test:all"
npm run -s test:all
step "npm run build (into $dist)"
ML_DIST="$dist" npm run -s build
step "npm run e2e"
ML_E2E_PREBUILT="$dist" npm run -s e2e
