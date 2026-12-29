# ADR-010: Where We Test, and How the Owner Tries the API

**Status:** Accepted

## The Question
[ADR-006](006-tech-stack.md) chose Vitest for rules and the database, and Playwright for whole journeys. It did not say how much to test at each level. Browser tests now take most of the time of the tests, and everybody waits for them. The Owner also has no way to try a backend before its screen exists.

One run of `./check.sh` on GitHub, on 29 December 2026, for [pull request 42](https://github.com/aminlearningml/stagedoor/pull/42):

| Part | Tests | Time |
| :--- | :--- | :--- |
| Code tests, with a real database | 293 | 10 seconds |
| Browser tests, in two runs | 118 and 105 | 143 seconds |
| Everything together | | 4 minutes |

## The Decision

### 1. A test pyramid
We test each behaviour at the **lowest level that can show it**.

| Level | What it tests | With |
| :--- | :--- | :--- |
| **1. Code** (most tests) | Rules, words, dates and time zones, amounts, what a page shows for each status | Vitest |
| **2. API** | Every query and change over HTTP with a real database: permissions, errors, retries, many users at once | Vitest |
| **3. Requests** (few) | The complete flow of a feature and its main errors, with all programs running | Bruno |
| **4. Browser** (fewest) | One journey per user story, on a phone, with only a keyboard, and with axe | Playwright |

- **A browser test needs a reason:** it shows something that only a browser can show, such as focus, a cookie, a double click or a page without scripts.
- **A browser test moves down only after** a lower test covers the same behaviour. Rule T2 stays: no test is weakened.
- **A second run with a stopped program** runs only the tests about that program.

### 2. Bruno for requests
The repo has a collection of requests for each backend feature: the normal flow and the errors. The Owner opens it in the Bruno app. `./check.sh` runs the same files, so they stay correct.

**How Bruno gets in.** The backend accepts only queries that it knows, from a program with the app key. Both rules stay on everywhere.

- `compose.yaml`, which is only for your own computer and the checks, opens the port of the backend on `127.0.0.1`.
- It also gives the backend a second list of known queries: those of the collection. The image stays the same, and its own list has only the queries of the web app.
- Production doesn't use `compose.yaml`. Its settings never name the second list or open that port, and a check guards this when those settings arrive in step 2.

### 3. A target for the check
`./check.sh` takes at most **2 minutes** on GitHub. This is a target, not a measurement. When it takes longer, we look at the slowest part first.

## Why These

| We chose | Core argument | Weak spot |
| :--- | :--- | :--- |
| **A pyramid** | A code test is fast, and shows where the mistake is. A new look doesn't break it | A mistake between the levels can stay hidden. The browser found real mistakes in steps 4 and 5, so every user story keeps its journey |
| **Bruno** | Requests are plain files in our repo, so a change to the API and its requests are reviewed together. It is open source, supports GraphQL, and has a command for the checks | One more tool, and requests to maintain |
| **A target of 2 minutes** | The Owner and Claude both wait for this check, several times per step | It can tempt us to leave out a test. So the pyramid comes first, and the target second |

| We also looked at | Why not |
| :--- | :--- |
| **Postman** | The best known. But it is built around an account and its own cloud, and we want the requests in our repo |
| **Hurl** | Plain files and a command, but no app to click in |
| **Only the code tests** | They already call the real API. But they start the backend inside the test, so they can't show that the settings, the worker and the simulators work together, and the Owner can't try anything with them |
| **ESLint or another linter** | Doesn't matter here: Oxlint of [ADR-009](009-code-tools.md) takes less than a second |

## What Follows
- **An RFC names the level** of the test for each risk.
- **Two pull requests** come after this one: the Bruno setup, and the tests that move down with the faster check.
- **We look at this decision again** if a mistake reaches the Owner that a browser test would have caught, or if the check takes longer than 2 minutes after that work.
