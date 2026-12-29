#!/bin/sh
# Starts Stagedoor for development: a change to the backend or a simulator runs at once,
# without a new image. Run it again after a change to package.json, or to see a change to
# the web app. Stop it with Ctrl+C, and remove it with `docker compose down`.
set -e
cd "$(dirname "$0")"
exec docker compose -f compose.yaml -f compose.dev.yaml up --build "$@"
