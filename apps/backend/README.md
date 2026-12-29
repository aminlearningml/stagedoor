# The Backend and the Worker

One program and one image ([ADR-006](../../docs/adr/006-tech-stack.md)). `src/main.ts` answers the API, and `src/worker.ts` does the jobs.

| To | Run, at the top of the repo |
| :--- | :--- |
| Start it, with its database | `docker compose up --build backend worker payment-simulator` |
| Run all its checks | `./check.sh` |

- **Every request to `/graphql`** needs the app key of the web app, in the header `x-app-key`. A visitor's session token goes in `authorization`.
- **`schema.graphql`** is the contract. The resolver types are generated from it.
- **A module** has its own folder in `src/modules/`, and others use only its `index.ts`. There are five: `identity`, `catalog`, `inventory`, `orders` and `notifications`.
- **The worker** runs one job every minute. It finds out what happened to payments without an answer, sends back money that came too late, and releases the holds whose time is up.
- **Tables** are in the `tables.ts` of their module. After changing one, run `npm run db:generate --workspace apps/backend`, which writes a migration in `migrations/`.
- **Before the backend starts,** `src/migrate.ts` runs the migrations, and fills empty tables with the demo concerts of `src/demo/`.
- **To start over** with new demo data: `docker compose down --volumes`, then start again. This deletes your local database.
