# Stagedoor

A ticketing marketplace, built in the open from one vague request: *"We want a system to compete with Eventbrite."*

Customers find and buy tickets. Organisers offer them through a dashboard or an API. AI assistants will connect through the Model Context Protocol (MCP).

This repo shows how the system gets built as much as the system itself: the questions, the options, the decisions and the measured results.

**Status:** the design [decisions](docs/adr/) are made, including the tech stack. There is no marketplace code yet. The [roadmap](docs/00-roadmap.md) shows the steps we take to build it.

## Check It
You need Docker and Git.

- **Once, after you clone:** `git config core.hooksPath .githooks` scans for passwords and keys before every push.
- **Any time:** `./check.sh` runs every check. GitHub runs the same file on every pull request.
