#!/bin/sh
# Builds every program, checks the code, runs the tests, and starts everything once.
# It uses its own copy, so it never touches the one you have running or its data.
set -eu
cd "$(dirname "$0")/.."
export WEB_PORT=0 # Any free port, so it doesn't clash with your running copy.

compose() { docker compose --project-name stagedoor-check "$@"; }
trap 'compose --profile check down --volumes --remove-orphans > /dev/null 2>&1' EXIT

compose --profile check --progress plain build
compose run --rm test
compose up --detach --wait --wait-timeout 90
compose run --rm e2e
# The page must also say when something is wrong.
compose stop payment-simulator
# Only the tests about that: the others showed in the first run whether they pass (ADR-010).
compose run --rm --no-deps --env STOPPED_PART="Payment simulator" e2e \
  npx playwright test --config e2e/playwright.config.ts --trace off \
  payment-simulator-stopped status-page
