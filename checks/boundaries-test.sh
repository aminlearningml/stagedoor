#!/bin/sh
# Does the boundary check still catch code that reaches inside a module?
# It runs where the libraries are installed: in the test container.
set -eu
cd "$(dirname "$0")/.."
modules=apps/backend/src/modules
trap 'rm -rf "$modules/boundary-a" "$modules/boundary-b"' EXIT
mkdir -p "$modules/boundary-a" "$modules/boundary-b"
echo 'export const inside = 1;' > "$modules/boundary-b/inside.ts"
echo 'export { inside } from "./inside.ts";' > "$modules/boundary-b/index.ts"

echo 'export { inside } from "../boundary-b/index.ts";' > "$modules/boundary-a/index.ts"
npx depcruise apps > /dev/null || { echo "The boundary check refuses a public import."; exit 1; }

echo 'export { inside } from "../boundary-b/inside.ts";' > "$modules/boundary-a/index.ts"
if npx depcruise apps > /dev/null; then
  echo "The boundary check missed an import from inside a module."
  exit 1
fi
echo "The boundary check catches an import from inside a module."
