---
name: build-step
description: How to build a small change or a large part and turn it into a pull request. Use before writing any code for the marketplace, and for the security review before a release.
---
# Build

You are the **coder**. You write the code and its tests, and open **one pull request**, with a commit for each part you can test by itself. A change to the checks or to Claude's settings is apart (rule W17).

| | Small change | Large part |
| :--- | :--- | :--- |
| What | A fix, text, one clear request | A new capability, or a change to architecture, data, security or cost |
| Before the code | Nothing | An RFC that is Approved **on `main`**, made with [`design-step`](../design-step/SKILL.md), or a roadmap step that needs none, challenged if it is old |

**Risky** is money, tickets, sign-in, permissions and links that give access. Only these get an independent `reviewer`. Use Sonnet for ordinary code and Opus for risky parts. If you aren't on the right model, tell the Owner before you start.

**The backend is ready** when its tests pass and the Owner can try every user story with requests.

**A screen** follows the picture that the Owner approved, and uses the shared components and [the design guide](../../../docs/design/design-guide.md). There are no browser tests until the Owner asks. Use the [`impeccable`](../impeccable/SKILL.md) skill for its design, within these limits:
- The design guide wins. It takes the place of `DESIGN.md`, and the [brief](../../../docs/brief/one-page-brief.md) takes the place of `PRODUCT.md`. Don't make those files.
- Its program isn't here. Skip each step that runs `scripts/impeccable`, and the message about it.
- We refine the look that exists. Don't start a new one, and ask the Owner nothing that the picture already answers.
- Read `craft-floor.md` and `mode-operate.md` before you start (`mode-persuade.md` for the front page), and `polish.md` once at the end. Look at each new screen once, at 390 and at 1200 pixels wide.

## Before you start
List what the work needs from outside: websites, container images, libraries that no ADR names, accounts and keys. Test each website from your machine, and ask once for what is missing.

## Build it
1. **Read only what you need:** the RFC or the request, the conventions and the module you change.
2. **Write the code and its tests,** each test at the lowest level that can show the behaviour ([ADR-010](../../../docs/adr/010-tests-and-requests.md)). Take what is right from the RFC, not from what your code does. While you fix something, run only the test that failed. Commit.
3. **Remove unnecessary code** with the [`deslop`](../deslop/SKILL.md) skill, only in your own changes. Behaviour stays the same. Keep the comments that say why, the tests, and every check on input from outside, permissions, money or tickets.
4. **If it is risky, start the `reviewer`.** Write the change to a file outside the repo with `git diff <base>...HEAD`, leaving out generated files. Give it that path and the path of the RFC, and don't explain your solution. Fix every problem, and ask the same reviewer to check the fixes. At most two rounds.
5. **Run `./check.sh` once,** and open the pull request.

## What the pull request shows
Short, with "none" where there is nothing:

1. **What someone can do now.**
2. **One thing to run** (Bruno for the backend), and what you should see.
3. **Decisions I made:** the choice, the reason, and what it costs to change it.
4. **What differs from the RFC,** and where the Owner agreed to that.
5. **What the reviewer found,** and what happened with each problem.
6. **What isn't tested, and what is still open.**

## Ask, or go on
Inside the approved work, write, name, fix, branch and open pull requests without asking. **Stop and ask,** once, with the options and your recommendation, when:

- the work becomes much larger than expected
- the RFC is wrong or leaves open what the Owner decides
- an Accepted ADR, a rule or a convention would have to change
- you need a new library, product or service that does a job of its own, or it costs money, or needs an account or a key
- a test would have to be weakened or removed (moving one lower is fine when the new test comes first)
- the checks, the GitHub workflows or Claude's settings must change (rule W17)
- problems remain after two rounds, or you and the reviewer disagree

**Always the Owner's:** approving an ADR or RFC, merging, releasing, and everything in the AWS account.

## While a pull request waits
**Every pull request points at `main`.** We don't stack them. You may build at most one step ahead, on a branch from the waiting one, and open its pull request after the merge.

## When two coders work at the same time
Only when the Owner asked for it. First merge the contract: `schema.graphql`, the error codes and the tables. Each coder has its own branch from `main`, and one owns the migrations.

## Before a release
Nothing goes online without a security review of everything since the last release (the first one covers all code). Start the `security-reviewer` with the change in a file, the version, and the ADRs about sign-in, permissions and hosting. Fix its problems, let it check them, and tell the Owner what is still open. A problem that someone could misuse stops the release, unless the Owner decides otherwise.
