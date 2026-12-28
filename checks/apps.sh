#!/bin/sh
# Builds every program, checks the code, runs the tests, and starts everything once.
# It uses its own copy, so it never touches the one you have running or its data.
set -eu
cd "$(dirname "$0")/.."

compose() { docker compose --project-name stagedoor-check "$@"; }
trap 'compose --profile check down --volumes --remove-orphans > /dev/null 2>&1' EXIT

compose --profile check build --quiet
compose run --rm test
compose up --detach --wait --wait-timeout 90
