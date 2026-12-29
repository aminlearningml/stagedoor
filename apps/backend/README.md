# The Backend and the Worker

One program and one image ([ADR-006](../../docs/adr/006-tech-stack.md)). `src/main.ts` answers the API, and `src/worker.ts` does the jobs.

| To | Run, at the top of the repo |
| :--- | :--- |
| Start it, with its database | `docker compose up --build backend worker payment-simulator email-simulator` |
| Try it with requests | `docker compose up --build`, and open [`bruno/`](../../bruno/README.md) in the Bruno app |
| Run all its checks | `./check.sh` |

- **Every request to `/graphql`** needs the app key of the web app, in the header `x-app-key`. A visitor's session token goes in `authorization`, and the code of a link from an email in `x-link-code`.
- **Two kinds of session** use that same header. `startGuestSession` gives one for orders, and `signIn` gives one for the dashboard of an organiser. Neither can do what the other does. `demoAccounts` gives the accounts to sign in with, from `src/demo/accounts.ts`.
- **`POST /webhooks/email`** takes the reports of the email simulator. The signature is the proof, so it needs no app key.
- **`local/`** is only for your own computer and the checks. It isn't in the image: `compose.yaml` adds it.
- **`schema.graphql`** is the contract. The resolver types are generated from it.
- **A module** has its own folder in `src/modules/`, and others use only its `index.ts`. There are five: `identity`, `catalog`, `inventory`, `orders` and `notifications`.
- **The worker** sends an email as soon as the backend asks for it. Every minute it also finds out what happened to payments without an answer, sends back money that came too late, releases the holds whose time is up, and sends the emails that are still waiting.
- **Tables** are in the `tables.ts` of their module. After changing one, run `npm run db:generate --workspace apps/backend`, which writes a migration in `migrations/`.
- **Before the backend starts,** `src/migrate.ts` runs the migrations, and fills empty tables with the demo concerts of `src/demo/`. It also adds the demo accounts that are missing.
- **To start over** with new demo data: `docker compose down --volumes`, then start again. This deletes your local database.
