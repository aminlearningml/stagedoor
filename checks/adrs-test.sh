#!/bin/sh
# Tests the ADR and RFC check itself: it must pass good ones, and name the right rule for each mistake.
set -eu
cd "$(dirname "$0")"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
adr=$repo/docs/adr
rfc=$repo/docs/rfcs
roadmap=$repo/docs/00-roadmap.md

write() { # file, title, status, text
  printf '# %s\n\n**Status:** %s\n\n%s\n' "$2" "$3" "${4:-}" > "$adr/$1"
}

write_rfc() { # file, title, status, text
  printf '# %s\n\n**Status:** %s\n\n%s\n' "$2" "$3" "${4:-}" > "$rfc/$1"
}

# Every test starts from the same good repo: this is what main looks like.
git init --quiet "$repo"
mkdir -p "$adr" "$rfc"
write 001-scope.md "ADR-001: Scope" Accepted
write 002-parts.md "ADR-002: Parts" Proposed "Relies on [ADR-001](001-scope.md)."
write 003-old.md "ADR-003: Old idea" Rejected
write 004-stack.md "ADR-004: Stack" "Superseded by ADR-005"
write 005-new-stack.md "ADR-005: New stack" Accepted "Replaces [ADR-004](./004-stack.md#why)."
write_rfc 001-find.md "RFC-001: Find" Draft "Relies on [ADR-002](../adr/002-parts.md)."
write_rfc 002-hold.md "RFC-002: Hold" Approved "Relies on [ADR-005](../adr/005-new-stack.md)."
write_rfc 003-pay.md "RFC-003: Pay" Implemented "Relied on [ADR-004](../adr/004-stack.md)."
write_rfc 004-swap.md "RFC-004: Swap" "Stopped: nobody needs it"
cat > "$roadmap" <<'END'
- [x] **Check:** a script guards our rules for ADRs
- [x] **ADR: [Scope](adr/001-scope.md)**
- [x] **ADR: [Stack](adr/004-stack.md)**
- [ ] **ADR: Parts**
END
git -C "$repo" add --all
git -C "$repo" -c user.name=Test -c user.email=test@example.com -c commit.gpgsign=false \
  -c core.hooksPath=/dev/null commit --quiet --message "Good ADRs and RFCs"
git -C "$repo" update-ref refs/remotes/origin/main HEAD

# Runs the check on the changed repo, compares the outcome, and puts the good repo back.
expect() { # "pass" or the start of the expected problem, what we test
  result=0
  output=$(./adrs.sh "$repo" 2>&1) || result=$?
  case "$1:$result:$output" in
    pass:0:*) ;;
    W*:1:"$1"*) ;;
    *)
      echo "Test failed: $2. Expected: $1. Got exit code $result and:"
      echo "$output"
      exit 1
      ;;
  esac
  git -C "$repo" checkout --quiet -- .
  git -C "$repo" clean --quiet --force -d
}

expect pass "good ADRs and RFCs"

write 6-short.md "ADR-006: Short" Proposed
expect "W12: docs/adr/6-short.md needs a name" "a number without three digits"
write 001-again.md "ADR-001: Again" Proposed
expect "W12: docs/adr/001-again.md shares its number" "two ADRs with one number"
write 006-title.md "ADR-007: Title" Proposed
expect "W12: the first line of docs/adr/006-title.md" "a title with another number"

write 006-draft.md "ADR-006: Draft" Draft
expect "W13: docs/adr/006-draft.md needs one line" "a status we don't know"
write 002-parts.md "ADR-002: Parts" Accepted
expect pass "from Proposed to Accepted"
write 001-scope.md "ADR-001: Scope" Proposed
expect "W13: docs/adr/001-scope.md can't go from Accepted to Proposed" "a status that moves back"
write 003-old.md "ADR-003: Old idea" Accepted
expect "W13: docs/adr/003-old.md can't go from Rejected to Accepted" "a rejected ADR that comes back"
write 001-scope.md "ADR-001: Scope" "Superseded by ADR-005"
expect pass "from Accepted to Superseded"
write 005-new-stack.md "ADR-005: New stack" "Superseded by ADR-001"
expect "W13: docs/adr/005-new-stack.md can only be superseded by a newer" "an older replacement"
write 001-scope.md "ADR-001: Scope" "Superseded by ADR-009"
expect "W13: docs/adr/001-scope.md is superseded by ADR-009, which doesn't exist" "a missing replacement"
write 001-scope.md "ADR-001: Scope" "Superseded by ADR-002"
expect "W13: docs/adr/001-scope.md is superseded by ADR-002, which isn't Accepted" "an undecided replacement"

echo "See [ADR-009](docs/adr/009-gone.md)." > "$repo/README.md"
expect "W14: README.md links to docs/adr/009-gone.md" "a link to an ADR that doesn't exist"
write 001-scope.md "ADR-001: Scope" Accepted "See [ADR-002](002-parts.md)."
expect "W14: links between ADRs go in a circle" "two ADRs that link to each other"
write 001-scope.md "ADR-001: Scope" Accepted "See [ADR-001](001-scope.md)."
expect "W14: docs/adr/001-scope.md links to itself" "an ADR that links to itself"

echo "- [x] **ADR: [Parts](adr/002-parts.md)**" >> "$roadmap"
expect "W16: the roadmap ticks adr/002-parts.md" "a ticked box for a Proposed ADR"
echo "- [x] **ADR: Parts**" >> "$roadmap"
expect "W16: this ticked box needs a link" "a ticked box without a link"

write_rfc 5-short.md "RFC-005: Short" Draft
expect "W12: docs/rfcs/5-short.md needs a name" "an RFC number without three digits"
write_rfc 001-again.md "RFC-001: Again" Draft
expect "W12: docs/rfcs/001-again.md shares its number" "two RFCs with one number"
write_rfc 005-title.md "ADR-005: Title" Draft
expect "W12: the first line of docs/rfcs/005-title.md" "an RFC that calls itself an ADR"

write_rfc 005-status.md "RFC-005: Status" Proposed
expect "W13: docs/rfcs/005-status.md needs one line" "a status that only an ADR can have"
write_rfc 001-find.md "RFC-001: Find" Approved
expect pass "from Draft to Approved"
write_rfc 002-hold.md "RFC-002: Hold" Implemented
expect pass "from Approved to Implemented"
write_rfc 002-hold.md "RFC-002: Hold" "Stopped: too slow"
expect pass "from Approved to Stopped"
write_rfc 002-hold.md "RFC-002: Hold" Stopped
expect "W13: docs/rfcs/002-hold.md needs one line" "a stopped RFC without a reason"
write_rfc 001-find.md "RFC-001: Find" Implemented
expect "W13: docs/rfcs/001-find.md can't go from Draft to Implemented" "an RFC that skips the approval"
write_rfc 002-hold.md "RFC-002: Hold" Draft
expect "W13: docs/rfcs/002-hold.md can't go from Approved to Draft" "an RFC that moves back"
write_rfc 004-swap.md "RFC-004: Swap" Approved
expect "W13: docs/rfcs/004-swap.md can't go from Stopped to Approved" "a stopped RFC that comes back"

write_rfc 001-find.md "RFC-001: Find" Approved "Relies on [ADR-002](../adr/002-parts.md)."
expect "W15: docs/rfcs/001-find.md is Approved, but ../adr/002-parts.md isn't Accepted" "an undecided ADR"
write_rfc 002-hold.md "RFC-002: Hold" Approved "Relies on [ADR-004](../adr/004-stack.md)."
expect "W15: docs/rfcs/002-hold.md is Approved, but ../adr/004-stack.md isn't Accepted" "a superseded ADR"

git -C "$repo" update-ref -d refs/remotes/origin/main
result=0
./adrs.sh "$repo" > /dev/null 2>&1 || result=$?
if [ "$result" -ne 2 ]; then # 2 means "couldn't check". Passing here would hide a mistake.
  echo "Test failed: without origin/main the check must stop (exit code $result)."
  exit 1
fi
echo "The ADR and RFC check passes good ones and catches each mistake."
