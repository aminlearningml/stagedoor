#!/bin/sh
# Looks for passwords and keys in every commit (rule W2), also in files that were deleted later.
# It scans this repo, or the folder you name: checks/secrets.sh /some/other/repo
set -e
repo=$(cd "${1:-$(dirname "$0")/..}" && pwd)

# The long fingerprint (sha256) pins the exact scanner, so it can't change without a pull request.
# --network none keeps the scan offline, so a key it finds is never sent anywhere.
# --redact hides what it finds, because the logs of a public repo are public.
docker run --rm --network none -v "$repo:/repo:ro" \
  ghcr.io/betterleaks/betterleaks:v2.0.3@sha256:71cbc4c4a4e5778ee99f178c0ddd1cfd5c7df2619c95b159fe3514e0dab27cf3 \
  git /repo --redact --no-banner
