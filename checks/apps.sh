#!/bin/sh
# Builds every program, checks the code, runs the tests, and starts everything once.
# It uses its own copy, so it never touches the one you have running or its data.
set -eu
cd "$(dirname "$0")/.."
# Any free port, so it doesn't clash with your running copy.
export WEB_PORT=0 BACKEND_PORT=0 TIME_SKIPPER_PORT=0

compose() { docker compose --project-name stagedoor-check "$@"; }
trap 'compose --profile check down --volumes --remove-orphans > /dev/null 2>&1' EXIT

compose --profile check build --quiet
compose run --rm test
compose up --detach --wait --wait-timeout 90
# Do the programs find each other? The status page asks every part whether it works.
compose exec -T web node --eval '
  const page = await (await fetch("http://127.0.0.1:3000/status")).text();
  const parts = [...page.matchAll(/<\/svg>([^<]*)<\/strong>/g)].map((part) => part[1]);
  console.log("The status page says:", parts.join(", "));
  if (parts.length !== 6 || parts.some((part) => part !== "Works")) process.exit(1);
'
# The complete flow of each feature and its main errors, as the Owner runs them (ADR-010).
compose run --rm bruno
