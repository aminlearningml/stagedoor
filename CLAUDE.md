# Start Here

Stagedoor is a ticketing marketplace. The Owner decides and merges. Claude does the work up to an open pull request.

## Where to look
Read only what your task needs.

| You need | Read |
| :--- | :--- |
| Our words, rules (W, T, S) and which page wins | [`docs/glossary.md`](docs/glossary.md) |
| How to name, store and write things | [`docs/conventions.md`](docs/conventions.md) |
| How it looks and sounds, and the rules for components | [`docs/design/design-guide.md`](docs/design/design-guide.md) |
| What we do now | [`docs/00-roadmap.md`](docs/00-roadmap.md) |
| Why something is the way it is | The ADR about it, in [`docs/adr/`](docs/adr/) |

`docs/research/` is background. Open it only when a task asks for it.

## Always
- **Once per clone:** `git config core.hooksPath .githooks`, so a key is stopped before it is pushed.
- **Before a pull request:** `./check.sh` passes.
- **A new feature:** use the `design-step` skill first. It says what the Owner decides, and when a design is ready to build.
- **Building or repairing code:** use the `build-step` skill. It says who does what, and when to ask the Owner.
- **Generated files** are never edited by hand, and never read without a reason. Change their source and generate them again.
- **A new module follows the first one** as its example. We write no generator for it until the same code exists three times.
