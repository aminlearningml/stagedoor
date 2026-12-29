#!/bin/sh
# Tests text-only.sh: only .md files may skip the build and the tests.
set -eu
cd "$(dirname "$0")"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT

commit() {
  git -C "$repo" add --all
  git -C "$repo" -c user.name=Test -c user.email=test@example.com -c commit.gpgsign=false \
    -c core.hooksPath=/dev/null commit --quiet --message "Change"
}

expect() { # text or everything, what changed
  if ./text-only.sh "$repo"; then got=text; else got=everything; fi
  if [ "$got" != "$1" ]; then
    echo "text-only.sh ran $got instead of $1 for $2"
    exit 1
  fi
  git -C "$repo" reset --quiet --hard origin/main
  git -C "$repo" clean --quiet --force
}

git init --quiet "$repo"
echo "Read me" > "$repo/README.md"
echo "code" > "$repo/main.ts"
commit
if ./text-only.sh "$repo"; then
  echo "text-only.sh ran text instead of everything for a repo without origin/main"
  exit 1
fi
git -C "$repo" update-ref refs/remotes/origin/main HEAD

expect everything "nothing"
echo "More" >> "$repo/README.md"
commit
expect text "a committed .md file"
echo "Draft" > "$repo/new.md"
expect text "a new .md file that isn't committed"
echo "More" >> "$repo/README.md"
echo "more" >> "$repo/main.ts"
commit
expect everything "text and code"
echo "new" > "$repo/check.sh"
expect everything "a new file that isn't committed"
rm "$repo/main.ts"
commit
expect everything "a removed code file"
git -C "$repo" mv main.ts main.md
commit
expect everything "code renamed to .md"
echo "text-only.sh only lets .md files skip the tests."
