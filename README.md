# Stagedoor

A ticketing marketplace, built in the open from one vague request: *"We want a system to compete with Eventbrite."*

Customers find and buy tickets. Organisers offer them through a dashboard or an API. AI assistants will connect through the Model Context Protocol (MCP).

This repo shows how the system gets built as much as the system itself: the questions, the options, the decisions and the measured results.

**Status:** the design [decisions](docs/adr/) are made, including the tech stack. Visitors can find a concert, hold tickets for 10 minutes, pay for them with a simulated payment, and get the confirmation in a demo inbox. The [roadmap](docs/00-roadmap.md) shows the steps we take to build it.

## Start It
You need Docker and Git.

`docker compose up --build` starts everything. Then open http://localhost:3000, which lists the concerts. http://localhost:3000/status shows whether each part works. `docker compose down` stops it all.

While you change the backend or a simulator, use `./dev.sh` instead. The programs then run the code in this folder, and start again when it changes, also after a `git pull`. A new migration or a new Bruno query needs no command. Run `./dev.sh` again after a change to `package.json`, or to see a change to the web app.

## Try the Backend
The [Bruno](https://www.usebruno.com/) app sends requests to the backend, without a screen. Start Stagedoor, and open the folder [`bruno/`](bruno/README.md) in Bruno. If a port is taken on your computer, set `WEB_PORT`, `BACKEND_PORT` or `TIME_SKIPPER_PORT`. Bruno needs the last two in the Vars of the collection.

## Check It

- **Once, after you clone:** `git config core.hooksPath .githooks` scans for passwords and keys before every push.
- **Any time:** `./check.sh` runs every check. GitHub runs the same file on every pull request. When only `.md` files changed, it runs only the text checks.
