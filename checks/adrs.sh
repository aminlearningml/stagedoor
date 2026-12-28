#!/bin/sh
# Checks the rules for ADRs and RFCs: W12 to W16 in docs/glossary.md.
# It checks this repo, or the folder you name: checks/adrs.sh /some/other/repo
#
# It expects every ADR to start like this:
#
#   # ADR-001: A short title
#
#   **Status:** Proposed
#
# A replaced ADR says "Superseded by ADR-004", without a link. The new ADR can then link to
# the old one, and the links still don't go in a circle.
#
# An RFC starts the same way, with RFC-001 and Draft, Approved, Implemented or
# "Stopped: the reason". It relies on every ADR that it links to.
set -eu
export LC_ALL=C # Makes a-z mean the same letters on every machine.
cd "${1:-$(dirname "$0")/..}"

# Each check below prints one line for every problem it finds, and nothing when all is well.

# W12: the file name has a unique three-digit number, and the title has the same one.
check_names() { # ADR or RFC, its folder
  for file in "$2"/*; do
    [ -e "$file" ] || continue # There are none yet.
    if ! echo "${file##*/}" | grep -Eq '^[0-9]{3}-[a-z0-9-]+\.md$'; then
      echo "W12: $file needs a name like 001-short-name.md"
      continue
    fi
    number=$(number_of "$file")
    if ! head -n 1 "$file" | grep -q "^# $1-$number: ."; then
      echo "W12: the first line of $file must be \"# $1-$number: \" and a title"
    fi
    same_number=$(find "$2" -name "$number-*" | wc -l)
    if [ "$same_number" -gt 1 ]; then echo "W12: $file shares its number with another $1"; fi
  done
}

# W13: the status is one we know, and it only moved forward since this branch left main.
check_statuses() {
  for file in docs/adr/[0-9]*.md; do
    [ -e "$file" ] || continue
    number=$(number_of "$file")
    new=$(status < "$file")
    case $new in
      Proposed | Accepted | Rejected) ;;
      "Superseded by ADR-"[0-9][0-9][0-9]) check_replacement "$file" "$number" "${new##*-}" ;;
      *)
        echo "W13: $file needs one line \"**Status:** \" with Proposed, Accepted, Rejected or Superseded by ADR-000"
        continue
        ;;
    esac

    old_file=$(git ls-tree --name-only "$base" docs/adr/ | grep "^docs/adr/$number-" || true)
    [ -n "$old_file" ] || continue # This ADR is new.
    old=$(git show "$base:$old_file" | status)
    case "${old%% *} to ${new%% *}" in
      "Proposed to Proposed" | "Proposed to Accepted" | "Proposed to Rejected") ;;
      "Accepted to Accepted" | "Accepted to Superseded") ;;
      "Rejected to Rejected" | "Superseded to Superseded") ;;
      *) echo "W13: $file can't go from ${old%% *} to ${new%% *}" ;;
    esac
  done
}

# W13: only a newer decision that the Owner accepted can replace an older one.
check_replacement() { # file, its number, the number of its replacement
  set -- "$1" "$2" "$3" "docs/adr/$3-"*.md
  if [ "$3" -le "$2" ]; then
    echo "W13: $1 can only be superseded by a newer ADR"
  elif [ ! -e "$4" ]; then
    echo "W13: $1 is superseded by ADR-$3, which doesn't exist"
  else
    case $(status < "$4") in
      Accepted | Superseded*) ;;
      *) echo "W13: $1 is superseded by ADR-$3, which isn't Accepted" ;;
    esac
  fi
}

# W13 for RFCs: the status is one we know, and it only moved forward since this branch left main.
check_rfc_statuses() {
  for file in docs/rfcs/[0-9]*.md; do
    [ -e "$file" ] || continue
    new=$(status < "$file")
    case $new in
      Draft | Approved | Implemented | "Stopped: "?*) ;;
      *)
        echo "W13: $file needs one line \"**Status:** \" with Draft, Approved, Implemented or \"Stopped: the reason\""
        continue
        ;;
    esac

    old_file=$(git ls-tree --name-only "$base" docs/rfcs/ | grep "^docs/rfcs/$(number_of "$file")-" || true)
    [ -n "$old_file" ] || continue # This RFC is new.
    old=$(git show "$base:$old_file" | status)
    case "${old%%:*} to ${new%%:*}" in
      "Draft to Draft" | "Draft to Approved" | "Draft to Stopped") ;;
      "Approved to Approved" | "Approved to Implemented" | "Approved to Stopped") ;;
      "Implemented to Implemented" | "Stopped to Stopped") ;;
      *) echo "W13: $file can't go from ${old%%:*} to ${new%%:*}" ;;
    esac
  done
}

# W15: an Approved RFC relies only on Accepted ADRs.
check_rfc_adrs() {
  adr_links | sort -u | while read -r link page; do
    case $page in (docs/rfcs/*) ;; (*) continue ;; esac
    [ "$(status < "$page")" = Approved ] || continue
    [ -e "docs/rfcs/$link" ] || continue # W14 already reports it.
    if [ "$(status < "docs/rfcs/$link")" != Accepted ]; then
      echo "W15: $page is Approved, but $link isn't Accepted"
    fi
  done
}

# W14: every ADR that a page links to exists, and links between ADRs never go in a circle.
check_links() {
  adr_links | while read -r link page; do
    if [ ! -e "$(dirname "$page")/$link" ]; then
      echo "W14: $page links to $link, which doesn't exist"
    elif [ "$page" = "docs/adr/${link##*/}" ]; then
      echo "W14: $page links to itself"
    fi
  done

  # tsort puts things in order, and complains when a circle makes that impossible.
  # The "(" before docs/adr is needed: without it, the older shell on a Mac can't read this part.
  circle=$(adr_links | while read -r link page; do
    case $page in (docs/adr/*) echo "${page##*/} ${link##*/}" ;; esac
  done | tsort 2>&1 > /dev/null || true)
  if [ -n "$circle" ]; then echo "W14: links between ADRs go in a circle: $circle"; fi
}

# W16: a ticked ADR box in the roadmap links to its ADR, and that ADR was accepted.
check_roadmap() {
  roadmap=docs/00-roadmap.md
  if [ ! -e "$roadmap" ]; then
    echo "W16: $roadmap is missing"
    return
  fi
  grep -E '^ *[-*+] \[[xX]\] \**\[?ADR' "$roadmap" | while read -r box; do
    links=$(printf '%s\n' "$box" | links | grep '^adr/' || true)
    if [ -z "$links" ]; then echo "W16: this ticked box needs a link to its ADR: $box"; fi
    for link in $links; do
      [ -e "docs/$link" ] || continue # W14 already reports it.
      case $(status < "docs/$link") in
        Accepted | Superseded*) ;; # A superseded ADR was accepted first.
        *) echo "W16: the roadmap ticks $link, which isn't Accepted" ;;
      esac
    done
  done
}

number_of() { basename "$1" | cut -c 1-3; }

status() { sed -n 's/^\*\*Status:\*\* //p'; }

# Prints where each Markdown link goes, without the #section.
links() { grep -oE '\](\(|: +)[^) #]+' | sed -E 's/^\](\(|: +)//; s/^\.\///'; }

# Prints "link page" for every link to an ADR, in every page of the repo.
adr_links() {
  git -c core.quotePath=false ls-files --cached --others --exclude-standard '*.md' |
    while read -r page; do
      [ -e "$page" ] || continue # Deleted, but not committed yet.
      links < "$page" | while read -r link; do
        case $link in
          *://*) ;; # Another website.
          adr/*.md | */adr/*.md) echo "$link $page" ;;
          */*) ;;
          *.md) case $page in docs/adr/*) echo "$link $page" ;; esac ;;
        esac
      done
    done
}

# The commit where this branch left main. Without it we can't see how a status moved, so we stop.
if ! base=$(git merge-base origin/main HEAD); then
  echo "Can't find origin/main to compare with. Run: git fetch origin main"
  exit 2
fi

problems=$(
  check_names ADR docs/adr
  check_names RFC docs/rfcs
  check_statuses
  check_rfc_statuses
  check_rfc_adrs
  check_links
  check_roadmap
)
if [ -n "$problems" ]; then
  echo "$problems"
  exit 1
fi
echo "The ADRs and RFCs follow the rules."
