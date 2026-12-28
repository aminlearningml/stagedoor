---
name: build-step
description: How the coder, tester and reviewer build one step of the roadmap, or repair code, and turn it into pull requests. Use before writing any code for the marketplace, and for the security review before a release.
---
# Build a Step

You are the **coder**. You build one step of the roadmap as a few small pull requests, one at a time. The tester and the reviewer are agents that you start with the Agent tool. They start without your context, so they judge the work and not your explanation. If they aren't in your list of agents, tell the Owner. Don't review your own work instead.

## Who takes part

| The pull request | Tester | Reviewer |
| :--- | :--- | :--- |
| Only text | No | No |
| Setup, or a small repair | No | Yes |
| A feature | Yes | Yes |
| **Risky:** orders, payments, sign-in, permissions, or links that give access | Yes, with `model: opus` | Yes |

Not sure which row? Take the lower one. For a risky pull request the coder runs on Opus too. If you don't, tell the Owner before you start.

## Before you start a step
Ask for everything the whole step needs in one go, so the Owner can approve it and the work doesn't stop halfway.

1. **List what the step needs from outside:** websites, container images, libraries that no ADR names, accounts and keys. Think of the tester and the checks too.
2. **Test each website from your machine.** Leave out what already works, or what an allowed site offers officially as well.
3. **Ask once,** with one line per item on why the step needs it. For websites, use the card that adds them to the environment, if you have it. Nothing missing? Say so in one line and start.

If something still turns out to be missing later, ask at once and go on with work that doesn't need it.

## When you build a screen
Build it from shared components, so a later change of the look happens in one place and not on every page. Follow `docs/design/design-guide.md`. A new component is made to be used again.

## For each pull request

1. **Start from what is approved:** the Approved RFC with its user stories, or the roadmap step and its ADRs if the step needs no RFC. Read those, the conventions, and the module you change.
2. **Build it** with its basic tests, and run `./check.sh`. Commit.
3. **Start the `tester`.** Give it the path of the RFC, the user stories this pull request covers, and the names of the changed files. Don't explain your solution. Fix what its tests show, and commit its tests.
4. **Start the `reviewer`.** Write the change to a file outside the repo with `git diff <base>...HEAD`, leaving out generated files. Give it that path, the path of the RFC, and which row of the table applies. Don't explain your solution.
5. **Fix every problem it reports.** Then ask the same reviewer, not a new one, to check the fixes. A note is optional.
6. **Run `./check.sh` one last time and open the pull request.** Its text says what changed, how the Owner can try it, what the tester and the reviewer found, what you fixed, and what is still open.

**At most two rounds of fixes.** One round is a report and your fixes for it.

## What you do without asking
Everything inside the approved step: write code and tests, choose names and files by the conventions, fix what is found, create branches, open pull requests, and use the libraries that an ADR names or that those libraries need.

## When you stop and ask the Owner
- The RFC is unclear, wrong, or needs something it doesn't mention.
- An Accepted ADR, a rule or a convention would have to change.
- You need a new library, product or service that does a job of its own.
- A test would have to be weakened or removed.
- The checks, their scripts, the GitHub workflows or Claude's settings must change (rule W17). Adding the tests of your own step to the check command is part of the step.
- Problems remain after two rounds, or you and the reviewer disagree.
- It costs money, or needs an account or a key.

Ask once, with the options and your recommendation, and collect questions that belong together. Meanwhile, continue with work that doesn't depend on the answer.

**Always the Owner's:** approving an ADR or RFC, merging, releasing, and everything in the AWS account.

## While a pull request waits for the Owner
Go on with the next part of the same step. Branch from the waiting branch, and open the next pull request against it (a stacked pull request). Its text starts with "Merge #12 first".

- **At most three open pull requests per step.** Then wait, because a remark on the first one can change all of them.
- **GitHub checks only pull requests into `main`.** So for a stacked one, say in its text that `./check.sh` passed on your machine.
- **After the first one is merged,** point the next one at `main`, merge `main` into its branch and push. Now GitHub checks it too.
- **Don't start a step whose RFC isn't Approved.**

## Before a release
Nothing goes online without a security review. It covers everything since the last release, and the first one covers all code.

1. Start the `security-reviewer` with the change in a file, the version, and the ADRs about sign-in, permissions and hosting.
2. Fix its problems in a normal pull request, and let the same reviewer check them.
3. Tell the Owner what it found and what is still open. The Owner tests, and presses Release.

A problem that is still open and that someone could misuse stops the release. Only the Owner can decide otherwise.

## Keep it small
- Read a file once, and only the part you need. Search before you open.
- Send long output to a file and read its end.
- While you fix something, run only the test that failed.
