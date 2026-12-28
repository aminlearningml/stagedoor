#!/bin/sh
# Tests the scan itself: it must pass a clean repo, and fail when a key was committed and then deleted.
set -e
cd "$(dirname "$0")"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT

commit() {
  git -C "$repo" add --all
  git -C "$repo" -c user.name=Test -c user.email=test@example.com -c commit.gpgsign=false \
    -c core.hooksPath=/dev/null commit --quiet --message "$1"
}

git init --quiet "$repo"
echo "Set GITHUB_TOKEN in your own .env file." > "$repo/README.md"
commit "Clean file"
if ! ./secrets.sh "$repo" > "$repo/.git/scan.log" 2>&1; then
  cat "$repo/.git/scan.log"
  echo "Test failed: the scan did not pass a clean repo."
  exit 1
fi

# A made-up key, written in two parts so that the scan of this repo doesn't find it here.
echo "GITHUB_TOKEN=ghp_""x7Kq2LmZ9vTbR4nWc8YdJ5sHf3GaP6eUoB1i" > "$repo/token.env"
commit "Add a key by mistake"
rm "$repo/token.env"
commit "Delete the key"
result=0
./secrets.sh "$repo" > "$repo/.git/scan.log" 2>&1 || result=$?
if [ "$result" -ne 1 ]; then # 1 means "found something". Anything else means the scan is broken.
  cat "$repo/.git/scan.log"
  echo "Test failed: the scan did not find the key (exit code $result)."
  exit 1
fi
echo "The scan passes a clean repo and catches a deleted key."
