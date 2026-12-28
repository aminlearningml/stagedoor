# Stagedoor

A ticketing marketplace, built in the open from one vague request: *"We want a system to compete with Eventbrite."*

Customers find and buy tickets. Organisers offer them through a dashboard or an API. AI assistants will connect through the Model Context Protocol (MCP).

This repo shows how the system gets built as much as the system itself: the questions, the options, the decisions and the measured results.

**Status:** the design [decisions](docs/adr/) are made, including the tech stack. The programs start and check each other, but the marketplace can't do anything yet. The [roadmap](docs/00-roadmap.md) shows the steps we take to build it.

## Start It
You need Docker and Git.

`docker compose up --build` starts the database, the backend, the worker and both simulators. `docker compose ps` shows which of them are healthy, and `docker compose down` stops them.

## Check It

- **Once, after you clone:** `git config core.hooksPath .githooks` scans for passwords and keys before every push.
- **Any time:** `./check.sh` runs every check. GitHub runs the same file on every pull request.
