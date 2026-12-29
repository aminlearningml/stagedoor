#!/bin/sh
# Every check of this repo (rule T1). The Owner, Claude and GitHub all run this same file.
# It needs only Docker and Git.
set -e # Stop at the first problem.
cd "$(dirname "$0")"

# A change to only text needs only the text checks (rule W2).
if checks/text-only.sh; then
  checks/secrets.sh # Is there a password or key in any commit?
  checks/adrs.sh    # Do the ADRs and RFCs follow the rules?
  echo "All text checks passed. Only .md files changed, so nothing was built or tested."
  exit 0
fi

checks/text-only-test.sh # Does only text skip the tests?
checks/secrets-test.sh   # Does the scanner still catch a key?
checks/secrets.sh        # Is there a password or key in any commit?
checks/adrs-test.sh      # Does the check for ADRs and RFCs still catch mistakes?
checks/adrs.sh           # Do the ADRs and RFCs follow the rules?
checks/apps.sh           # Does the code pass its checks and tests, and does everything start?

echo "All checks passed."
