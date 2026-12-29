# Glossary: Our Words, Homes and Rules

> Merging this page means the Owner agrees with every line in it.

## 1. Words

### Work

| Word | Meaning |
| :--- | :--- |
| **Owner** | The person this project belongs to. Decides, approves, merges and releases. |
| **Claude** | The AI that researches, drafts, builds and reviews. It never approves. |
| **Stage, phase, milestone** | A stage contains phases. A phase contains milestones. A milestone is one checkbox in the roadmap. |
| **Increment** | What one pull request adds. Usually it is a whole milestone, with a commit for each part. |
| **ADR** | One decision: the options, the choice and why. |
| **RFC** | The design of one large part, written before its code. It starts with the user stories: what someone can do, and why. |
| **Coder, reviewer** | The roles Claude takes when it builds. The coder writes the code and its tests. The reviewer starts without the coder's context, challenges each design, and reviews changes to money, tickets, sign-in, permissions and links that give access. A security reviewer checks everything before a release. |
| **Small change, large part** | A large part is a new capability, or a change to architecture, data, security or cost. A small change is a fix, text, or one clear request. |
| **Trial** | Throwaway code that helps us choose. It never enters `main`. What we learned does, as a result. |
| **Release** | A version the Owner tested and made public. |

### Testing

| Word | Meaning |
| :--- | :--- |
| **Check** | Fast and free, with the same answer every time. Runs on every pull request. |
| **Measurement** | Slow, paid, or different each time, such as a load test or an eval of an AI model. Runs when an RFC asks for it. Its outcome is a result. |

### The product

| Word | Meaning |
| :--- | :--- |
| **Marketplace** | The ticketing system: customers on one side, organisers on the other. |
| **Guest, account** | A guest buys without signing up. An account has a name, an address and a password. |
| **Owner of an organiser, event manager** | The people who work for an organiser. An event manager is an employee who creates and publishes concerts. Only the owner sees the income and manages the team. Older pages say "staff". Without "of an organiser", Owner is the person of this project. |
| **Companion** | Someone who goes to a concert with the customer. A companion doesn't work for an organiser. The customer can send them a ticket, to pay or as a gift. |
| **Support, admin** | The people who work for Stagedoor itself. |
| **Fee, payout** | The fee is what Stagedoor earns on a ticket. A payout is the organiser's money, sent after the concert. Both are simulated. |
| **Promotion** | A lower fee that Stagedoor gives for all concerts in a period. |
| **Lab** | One problem or possible feature that visitors can play with, apart from the marketplace. |
| **Post** | The story of one piece of work, for visitors. |

## 2. Where Each Fact Lives

Every fact has **one home**. Everything else links to it. We make a folder when its first file arrives, not before.

### What wins when two pages disagree

The higher one wins. We fix the lower one, or the Owner changes the higher one. Between two pages of the same kind, the newer approved one wins.

| Order | Home | What it holds |
| :--- | :--- | :--- |
| 1 | `docs/brief/` | Why Stagedoor exists, for whom, and what we don't claim |
| 2 | `docs/glossary.md` | Our words and rules (this page) |
| 3 | `docs/conventions.md` | How we [name, store and write things](conventions.md) |
| 3 | `docs/design/` | How it [looks and sounds](design/design-guide.md), and the rules for reusable components |
| 4 | `docs/adr/` | Decisions |
| 5 | `docs/00-roadmap.md` | What we do now, later, and not at all |
| 6 | `docs/rfcs/` | Designs |
| 7 | `apps/`, `labs/` | Code, with its tests and a README with its commands |

### What describes, and never decides

| Home | What it holds | If it doesn't match |
| :--- | :--- | :--- |
| `docs/research/` | Results of measurements and trials | A result is never edited to fit. If it contradicts a decision, the Owner looks at that decision again. |
| `docs/architecture/` | How the whole system works today | Fix the page |
| `docs/ops/` | How we deploy, monitor and recover | Fix the page |
| `posts/` | The story for visitors | Fix the post |
| `CLAUDE.md` | A short start page for Claude, with links to the homes above | Fix the page |
| `.claude/` | How Claude builds: the instructions for each role, and the steps from an RFC to a pull request | Fix the page |

The status of a pull request or a check lives on GitHub.

## 3. Rules

The numbers W1 to W17 match parallex. T is for testing, S for the structure of the product. W5 is left out, because T2 covers it.

### Decide and design

| # | Rule |
| :--- | :--- |
| W9 | Stack, data source and architecture choices need an Accepted ADR first. A trial is allowed before that. |
| W10 | A large part needs an RFC that is Approved on `main` before its code. A small change does not. |
| W12 | An ADR or RFC has a three-digit number, and its file name starts with it: `ADR-001` is `docs/adr/001-short-name.md`. |
| W13 | A status only moves forward. ADR: Proposed, then Accepted or Rejected. An Accepted ADR can become Superseded by a newer one. RFC: Draft, then Approved, then Implemented. A Draft or Approved RFC can become Stopped, with the reason. |
| W14 | Every ADR that a document links to exists, and the links never go in a circle. |
| W15 | An RFC is Approved only when every ADR it relies on is Accepted. If one is Superseded later, an Approved RFC is updated or Stopped. An Implemented RFC stays as it is. |

### Change

| # | Rule |
| :--- | :--- |
| W1 | A change reaches `main` only through a pull request, and every pull request points at `main`. The one exception is the very first commit, which is empty, because a pull request needs a `main` to compare with. |
| W2 | Every check that the change needs has passed. The scan for passwords and keys always runs, also before a push. A change to only `.md` files needs only the text checks. |
| W3 | A pull request does one thing and can be undone in one step. |
| W4 | The Owner can explain what the change does and why. The pull request makes that possible: it shows how to try the change, which decisions Claude made, what the reviewer found, and what isn't tested. |
| W6 | `CLAUDE.md` and the docs are still true after the change. |
| W8 | Claude may work alone up to an open pull request. Only the Owner merges. |
| W17 | Claude asks the Owner before it changes anything that enforces these rules: the checks, their scripts, the GitHub workflows, or Claude's settings and hooks. Such a change gets its own pull request. |

### Finish and release

| # | Rule |
| :--- | :--- |
| W7 | A merge never starts a release. The Owner tests first, then releases by hand. |
| W11 | A milestone is Done when its last pull request is merged. That pull request also ticks its box in the roadmap. |
| W16 | The roadmap box of an ADR is ticked only when that ADR is Accepted. |

### Test

| # | Rule |
| :--- | :--- |
| T1 | Every app and lab has one command that starts it with sample data, and one that runs all its checks. One command at the top of the repo runs the checks of everything, including tests that cross apps. They are the same for the Owner, for Claude and on GitHub. |
| T2 | Every change in behaviour comes with a test, and no test is weakened to make it pass. |
| T3 | We add a new type of test only for a risk the current ones can't catch. The RFC names that risk, and says if it is a check or a measurement. |

### Structure and honesty

| # | Rule |
| :--- | :--- |
| S1 | The marketplace never depends on a lab. Any lab can be deleted without breaking it. |
| S2 | Every number in a post links to a result. Every result says when, on what and with which command it was measured, so someone else can repeat it. |

## 4. How a Yes Is Recorded

1. Claude opens a pull request with an ADR as Accepted, or an RFC as Approved. On its branch, that status is only a proposal.
2. The Owner asks, changes or says no.
3. **The merge is the yes.** Only the Owner merges (rule W8), so nobody has to change the status and wait for the checks again.
4. An ADR that needs more thought can be merged as Proposed. A rejected ADR is merged too, as Rejected, so visitors can see what we didn't choose.

## 5. Who Guards Each Rule

| Guard | Rules |
| :--- | :--- |
| A script, run by the check command and on GitHub | W2, W12 to W16, S1, and the links in S2 |
| GitHub's lock on `main`, if the repo's plan has it | W1, W2 |
| The Owner, when reading the pull request | W3, W4, W6, W7, W9, W10, W11, W17, T1 to T3, S2 |
| Claude's promise, which GitHub can't check | W8. Claude works through the Owner's own GitHub account, so GitHub can't tell the two apart. |
