---
name: build-step
description: How the coder, tester and reviewer build one step of the roadmap, or repair code, and turn it into pull requests. Use before writing any code for the marketplace, and for the security review before a release.
---
# Build a Step

You are the **coder**. You build one step of the roadmap as **one pull request**, with a commit for each part. A part is something you can build, test and review by itself, such as a module or a job of the worker. The tester and the reviewer are agents that you start with the Agent tool. They start without your context, so they judge the work and not your explanation. If they aren't in your list of agents, tell the Owner. Don't review your own work instead.

**When does a step become two pull requests?** When the parts are useful by themselves, such as two backend features. A change to the checks or to Claude's settings is always apart (rule W17).

## The order of the work

1. **The backend, and only the backend for now.** It is ready when its tests pass and the Owner can try every user story with requests.
2. **Screens only when the Owner starts them.** Until then nobody builds or changes a screen, not even a rough one. The ones we have stay as they are. The RFC still says what each screen needs from the API, so the backend is complete.
3. **Then a better look, only if the Owner asks for it.** Design tools and design skills belong here, not earlier.

**No browser tests for now** ([ADR-010](../../../docs/adr/010-tests-and-requests.md)). Test at the level of the code or the API.

## Who takes part

| The part | Tester | Reviewer |
| :--- | :--- | :--- |
| Only text | No | No |
| Setup, or a small repair | No | Yes |
| A feature | Yes | Yes |
| **Risky:** orders, payments, sign-in, permissions, or links that give access | Yes, with `model: opus` | Yes |

Not sure which row? Take the lower one. For a risky part the coder runs on Opus too. If you don't, tell the Owner before you start.

## Before you start a step
Ask for everything the whole step needs in one go, so the Owner can approve it and the work doesn't stop halfway.

1. **List what the step needs from outside:** websites, container images, libraries that no ADR names, accounts and keys. Think of the tester and the checks too.
2. **Test each website from your machine.** Leave out what already works, or what an allowed site offers officially as well.
3. **Ask once,** with one line per item on why the step needs it. For websites, use the card that adds them to the environment, if you have it. Nothing missing? Say so in one line and start.

If something still turns out to be missing later, ask at once and go on with work that doesn't need it.

## When you build a screen
Only when the Owner started the work on the screens. Build it from shared components, so a later change of the look happens in one place and not on every page. Follow `docs/design/design-guide.md`. A new component is made to be used again.

## For each part

1. **Start from what is approved:** the RFC that is Approved **on `main`** and [ready to build](../design-step/SKILL.md), with its user stories, or the roadmap step and its ADRs if the step needs no RFC. Read those, the conventions, and the module you change.
2. **Build it** with its basic tests, at the lowest level that can show the behaviour ([ADR-010](../../../docs/adr/010-tests-and-requests.md)). Run the checks and tests of what you changed. Commit.
3. **Start the `tester`.** Give it the path of the RFC, the user stories this part covers, and the names of the changed files. Don't explain your solution. Fix what its tests show, and commit its tests.
4. **Remove unnecessary code** with the [`deslop`](../deslop/SKILL.md) skill, before every first review of a part. Look only at the changes of this part, not at everything since `main`, and leave generated files alone. Behaviour stays the same: a bug you find is a normal fix with a test. Keep the comments that say why, the tests, and every check on input from outside, permissions, money or tickets. Run the tests of what you changed again, and commit this apart.
5. **Start the `reviewer`.** Write the change to a file outside the repo with `git diff <base>...HEAD`, leaving out generated files. The base is the last commit before this part. For the last of several parts, the base is the commit where the step started, so someone also looks at how the parts fit together. Give it that path, the path of the RFC, and which row of the table applies. Don't explain your solution.
6. **Fix every problem it reports.** Then ask the same reviewer, not a new one, to check the fixes. A note is optional.

After the last part, run `./check.sh` and open the pull request.

**At most two rounds of fixes.** One round is a report and your fixes for it.

## What the pull request shows
The Owner trusts the work because it can be followed, not because Claude says that it is good. So the text has these parts, and says "none" where there is nothing:

1. **What someone can do now,** in one or two sentences.
2. **How to try it:** the command, and what you should see.
3. **Decisions I made** that the RFC left open: the choice, the reason, and what it costs to change it.
4. **What differs from the RFC,** and where the Owner agreed to that.
5. **What the tester and the reviewer found,** and what happened with each problem.
6. **What isn't tested, and what is still open.**

## What you do without asking
Everything inside the approved step: write code and tests, choose names and files by the conventions, fix what is found, create branches, open pull requests, and use the libraries that an ADR names or that those libraries need.

## When you stop and ask the Owner
- The RFC is wrong, contradicts itself, or you want to build something other than it says.
- The RFC leaves something open that [the Owner decides](../design-step/SKILL.md#1-clarify-the-goal). If Claude decides it, choose and list it in the pull request.
- An Accepted ADR, a rule or a convention would have to change.
- You need a new library, product or service that does a job of its own.
- A test would have to be weakened or removed. Moving one to a lower level is fine when the new test covers the same behaviour first, as ADR-010 says.
- The checks, their scripts, the GitHub workflows or Claude's settings must change (rule W17). Adding the tests of your own step to the check command is part of the step.
- Problems remain after two rounds, or you and the reviewer disagree.
- It costs money, or needs an account or a key.

Ask once, with the options and your recommendation, and collect questions that belong together. Meanwhile, continue with work that doesn't depend on the answer.

**Always the Owner's:** approving an ADR or RFC, merging, releasing, and everything in the AWS account.

## While a pull request waits for the Owner
**Every pull request points at `main`,** so it can't end up in the wrong branch. We don't stack them.

- **Go on with the next step** if its RFC is Approved **on `main`**, or if the roadmap says that it needs none. Make its branch from the waiting branch and push your commits, but don't open a pull request yet.
- **After the merge,** merge `main` into that branch, run `./check.sh` and open its pull request.
- **Is there a remark on the first one?** Fix that first, then merge the fix into the next branch.
- **At most one step ahead.** With nothing Approved left, write the next design with the `design-step` skill.

## When two coders work at the same time
Only when the Owner asked for it, because it uses more of everything. The design says which work can be apart.

1. **The contract comes first.** A small pull request with `schema.graphql`, the error codes and the tables is merged before the two start.
2. **Each coder has its own branch from `main`** and its own pull request. One of them owns the database migrations.
3. **The contract is wrong?** Stop both, fix it in one pull request to `main`, and let both take it over.
4. **Then it comes together.** The coder who is merged last runs the complete journey of the feature, and ticks the roadmap.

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
