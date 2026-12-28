# The Backend and the Worker

One program and one image ([ADR-006](../../docs/adr/006-tech-stack.md)). `src/main.ts` answers the API, and `src/worker.ts` does the jobs.

| To | Run, at the top of the repo |
| :--- | :--- |
| Start it, with its database | `docker compose up --build backend worker` |
| Run all its checks | `./check.sh` |

- **`schema.graphql`** is the contract. The resolver types are generated from it.
- **A module** gets its own folder in `src/modules/`, and others use only its `index.ts`. There are none yet.
- **Sample data:** there is none until the first table, in step 3.
