# The Web App

Next.js. It builds the pages and asks the backend for the data. It has no rules of its own and no database ([ADR-006](../../docs/adr/006-tech-stack.md)).

| To | Run, at the top of the repo |
| :--- | :--- |
| Start it, with all it needs | `docker compose up --build web`, then open http://localhost:3000 |
| Run all its checks | `./check.sh` |

- **Queries** are written in `lib/`. Their types and IDs are generated, and the backend accepts only these.
- **Pages** use the components in `components/`, and colours and sizes come from `app/tokens.css`.
