# ADR-006: The Tech Stack

**Status:** Accepted

## The Question
The earlier decisions say what the system must do. Which languages, products and libraries do we build it with?

The [brief](../brief/one-page-brief.md) says that the tech stack is an outcome, not a starting point. So we first list what the decisions ask for, and then compare options.

## What the Stack Must Do

| It must | Because |
| :--- | :--- |
| Save an order and its hold together, or not at all | [ADR-003](003-data-model.md) and [ADR-004](004-idempotent-purchases.md) |
| Let the database refuse a duplicate, such as a second open payment for one order | ADR-003 and ADR-004 |
| Generate the web app's types from one API contract, and validate every request | [ADR-002](002-parts-of-the-system.md) |
| Keep modules apart inside one program, guarded by a check | ADR-002 and [ADR-005](005-later-modules-and-waiting-room.md) |
| Answer 120 requests per second now, and allow more copies of the backend later | [ADR-001](001-first-scope-and-load.md) |
| Run every test with one command, on every machine | Rule T1 in the [glossary](../glossary.md) |
| Be something the Owner can read and explain | Rule W4 in the glossary |
| Have good support for MCP | Stage 2 of the [roadmap](../00-roadmap.md) |

## The Decision

| Part | Choice |
| :--- | :--- |
| **Language** | TypeScript everywhere, on Node.js 26 |
| **Database** | PostgreSQL 18 |
| **API** | GraphQL. The schema is written by hand and is the contract |
| **Web app** | Next.js 16, with a thin server layer |
| **Backend** | Node.js with Express 5 and Apollo Server 6 |
| **Database access** | Drizzle, for the tables, the queries and the migrations |
| **Background jobs** | pg-boss, in a separate worker |
| **Sign-in** | Our own, on the tables of ADR-003 |
| **Tests** | Vitest, Playwright and k6 |
| **Containers** | Docker for every program, and Docker Compose to start them together |

```
Browser
   |  cookie
Web app            (Next.js: builds pages, keeps the cookie)
   |  GraphQL, with the app key and the visitor's token
Backend            (Express + Apollo Server, eight modules)
   |                     \
PostgreSQL  <---------  Worker     (same image as the backend, runs the jobs)
                            |
                 Payment and email simulators
```

The backend also calls the payment simulator itself when a customer pays, and the email simulator reports back to the backend.

## Why These

| We chose | Because | Instead of | What it costs |
| :--- | :--- | :--- | :--- |
| **TypeScript** | One language for everything, which the Owner can review. All three languages sold tickets about equally fast in [our trial](../research/tech-stack-trial.md), because buyers wait for the same row in the database | **Go:** lighter, but a second language. **Rust:** read twice as fast, but the Owner can't review it yet | More memory |
| **PostgreSQL** | Has the transactions, locks and rules that ADR-003 needs | **CockroachDB:** spreads data over many machines, but was much slower when everyone changes the same row | One main machine takes all writes |
| **GraphQL** | One dashboard shows different parts per role, and each part asks for exactly the data it needs | **REST:** simpler to cache and familiar to organisers, but a dashboard page may need several requests | Caching and heavy queries need rules, see below |
| **Next.js** | The server builds concert pages, which is fast to open and good for search engines | **React without a server:** only files to host, but the browser builds every page | One more server to run |
| **Express and Apollo Server** | We have one GraphQL endpoint and very few others, so a small library is enough | **NestJS:** a fixed structure, but many concepts, and it still uses Apollo Server 5, which ends in June 2027. **Node.js alone:** faster, but then we write the HTTP part ourselves | We keep our own structure |
| **Drizzle** | Describes tables, rules, queries and migrations in one place | **Kysely:** faster in our trial, but doesn't describe the tables. **Prisma 7:** lost our check rules when it read the tables | Its version 1.0 isn't final yet |
| **pg-boss** | Keeps its jobs in PostgreSQL, so an order and its job are saved together | **RabbitMQ:** strong between many programs, but it needs a server, and an extra step to save a message together with the order. **BullMQ:** the same, with Redis. **Our own loop:** we would write retries and recovery ourselves | More work for the same database |
| **Our own sign-in** | Fits our guests and our hashed tokens | **Better Auth:** needs a name and an email address for every user, and stores session tokens readable. **Keycloak:** complete, but a heavy extra server | We are responsible for security mistakes |

## The Rules That Come With GraphQL
- **The web app sends only queries we know in advance.** Each gets an ID when we build the app. The backend refuses anything else from the web app.
- **Public data can be cached.** A query with an ID is a normal GET request, so a concert page can be saved for a few seconds. Personal data is never saved this way. The number of tickets on screen can be slightly old, and a purchase always checks the real one.
- **Organisers use the same API from outside,** from Phase 3. They write their own queries, so each query gets a cost limit. "All my concerts with all their orders" is refused, and "the first 50" is fine.
- **The module that owns the data checks the permission,** as ADR-002 says. An organiser who asks for a buyer's email address doesn't get it.
- **Placing an order** carries the idempotency key of ADR-004, and in a rush the pass of ADR-005.

The names and errors are in our [conventions](../conventions.md#4-api).

## Who Is Calling the Backend?
Every request from outside carries a proof, and the backend checks it itself.

| Caller | Proof | What the backend then knows |
| :--- | :--- | :--- |
| **Browser** | A cookie, only to the web app. It never calls the backend directly | Nothing yet |
| **Web app** | Its own **app key**, and the **session token** of the visitor if there is one | Which program is calling, and which person |
| **An organiser's program** (Phase 3) | An API key, which we show once and store as a hash | Which organiser, and what the key may do |
| **Worker** | None: it makes no request to the backend | The audit log says "system" and the name of the job |
| **Payment simulator** | It never calls us. We ask it, as ADR-004 says | |
| **Email simulator** | A signed message, following [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md) | It really comes from the simulator, and nobody changed it |

- **The session token is random,** and the database stores only its hash. A JWT (a signed pass that needs no database) can't easily be cancelled. With our token, signing out works at once, and it costs one lookup per request.
- **Scripts in the browser can't read the cookie** (`HttpOnly`). The web app also checks that a change really comes from our own site.
- **Passwords are hashed with Argon2id,** the [first choice of OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), which is built into Node.js.
- **The app key gives no rights over anyone's data.** With only that key, the web app can read public pages, let someone sign in, and start a guest session.

## The Worker
ADR-002 asks for a background worker. It is the same program and the same image as the backend, started with another command, so both always have the same version. It releases expired holds, finishes open payments, and sends messages.

Our own tables stay the truth: a Message says whether it was sent, and a job only says that someone must do it. A job can run twice, so every job is idempotent.

## The Layout

```
apps/
  web/                 Next.js
  backend/             one folder per module, and schema.graphql
  payment-simulator/
  email-simulator/
labs/                  later, such as the waiting room
```

- **The types on both sides are generated** from `schema.graphql`.
- **A check fails when a module uses the inside of another module.** A tool called dependency-cruiser does this.
- **The simulators** are small TypeScript programs with Express.

## Tests and Containers

| What | With | When |
| :--- | :--- | :--- |
| Rules and database, on a real PostgreSQL | Vitest | Every pull request |
| Whole journeys in a browser, such as Ana buying two tickets | Playwright | Every pull request |
| Load, such as 120 requests per second | k6 | When we want to measure |

| Where | How |
| :--- | :--- |
| **On the Owner's computer** | `docker compose up` starts everything |
| **Tests** | `./check.sh` runs them in the same kind of containers, also on GitHub |
| **Production** | The images that passed the tests are the ones we run |

## Is It Fast Enough?
In our trial, one copy of the backend on one CPU core answered 1,200 requests per second, a tenth of them orders. 95% were answered within 65 ms, and the target of ADR-001 is 500 ms. That was a short run without the web app and the simulators. The "sudden rush" lab measures the whole system.

## What Follows
- **The next decision** chooses where the containers run, and how we watch them. This stack needs a host that runs containers all the time, because the worker never stops.
- **Sign-in gets its own security review** before it goes online.
- **We must hide technical errors.** By default, Apollo Server showed the text of a failed query in our trial. A test guards this.
- **MCP** has an [official TypeScript library](https://github.com/modelcontextprotocol/typescript-sdk). It will probably need OAuth, and we'd use a ready-made part for that.
- **We look at this decision again when:**

| What we see | What we consider |
| :--- | :--- |
| A second program must react to the same events | RabbitMQ, which changes ADR-002 |
| The waiting room must hold very many people with little memory | Rust for that one app |
| Drizzle 1.0 is final | Upgrading, in its own pull request |
