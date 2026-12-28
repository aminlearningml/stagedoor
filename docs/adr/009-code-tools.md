# ADR-009: The Tools for Checking and Building Code

**Status:** Accepted

## The Question
[ADR-006](006-tech-stack.md) chose the language and the libraries. It did not say which tool finds likely bugs, which tool installs the libraries, or which tool makes types from the API contract. The first code needs all three.

## The Decision

| Job | Choice |
| :--- | :--- |
| **Find likely bugs** (linter) | Oxlint, with its rules that use types |
| **Install libraries** (package manager) | npm, with workspaces: one `package-lock.json` for all apps |
| **Make types from `schema.graphql`** | GraphQL Code Generator |

## Why These

| We chose | Core argument | Weak spot |
| :--- | :--- | :--- |
| **Oxlint** | It works with TypeScript 7, which we use. It finds mistakes that need types, such as a forgotten `await` | Its rules that use types have been [stable only since 2026](https://oxc.rs/blog/2026-07-22-type-aware-linting-stable), and it has fewer add-ons than ESLint |
| **npm** | It comes with Node.js, so there is nothing to install | A package can use a library that only another package listed. Our boundary check refuses a library that is listed nowhere, but does not see this case |
| **GraphQL Code Generator** | One contract gives the types on both sides. It also gives each query of the web app the ID that ADR-006 asks for | The types must be made again before the code is checked or built |

| We also looked at | Why not |
| :--- | :--- |
| **ESLint with typescript-eslint** | The most used. But typescript-eslint [does not support TypeScript 7](https://github.com/typescript-eslint/typescript-eslint/issues/12518) yet, so we would keep a second TypeScript installed |
| **Biome** | Checks and formats in one tool, but we already format with Prettier |
| **pnpm** | Stricter and faster than npm, but one more tool to install and explain |

## What Follows
- **Node.js runs our TypeScript files directly,** so the backend and the simulators have no build step. TypeScript only checks the types.
- **Generated types are not in Git.** Every build and check makes them again.
- **GitHub's checks may take 15 minutes,** and not 5: they now build images, and will test in a browser whose image is about 1 GB.
- **We look at this decision again** if Oxlint misses a bug that ESLint would have found, or if typescript-eslint supports our TypeScript and Oxlint gives us trouble.
