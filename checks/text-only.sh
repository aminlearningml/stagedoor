#!/bin/sh
# Succeeds when every file that changed since this branch left main ends in .md (rule W2).
# Then check.sh needs no build and no tests. When in doubt it fails, so everything runs.
# It looks at this repo, or the folder you name: checks/text-only.sh /some/other/repo
set -u
cd "${1:-$(dirname "$0")/..}" || exit 1
base=$(git merge-base origin/main HEAD 2> /dev/null) || exit 1
# Without renames, a code file that became an .md file still shows its old name.
tracked=$(git -c core.quotePath=false diff --name-only --no-renames "$base") || exit 1
new=$(git -c core.quotePath=false ls-files --others --exclude-standard) || exit 1
changed=$(printf '%s\n%s\n' "$tracked" "$new" | sed '/^$/d')
[ -n "$changed" ] || exit 1 # Nothing changed, such as on main itself.
! printf '%s\n' "$changed" | grep -qv '\.md$'
