# Trial: Which Tools Fit Our Decisions?

| | |
| :--- | :--- |
| **When** | 28 December 2026 |
| **On what** | A cloud machine with 4 CPU cores: 1 for the backend, 2 for the database and 1 for the test program |
| **How** | A small test program in Go sent requests from 40 clients at once, for 3 to 6 seconds, or a fixed number per second |
| **Code** | Throwaway code. It is not in this repo, as our rules say for a trial |

**These are rough indications.** The runs were short, and the same test differed by up to two times between runs. There was no web app, no payment and no real browser.

One **order** is one transaction: read the price, insert an order, its item, a reservation and its item, and lower two counters.

## 1. Language
The same two requests, on PostgreSQL 18, without a framework for database access. One run each.

| | Orders per second, one concert | Orders per second, 20 concerts | Concert pages per second | Memory |
| :--- | :--- | :--- | :--- | :--- |
| TypeScript (Node.js 22, Fastify) | 322 | 2,637 | 16,250 | 117 MB |
| Go 1.27 (net/http) | 311 | 2,377 | 14,809 | 25 MB |
| Rust 1.100 (axum) | 303 | 2,751 | 33,465 | 6 MB |

**What it tells us:** for one concert, the language makes no difference, because all buyers wait for the same row.

## 2. Database
The same TypeScript program.

| | Orders per second, one concert | Orders per second, 20 concerts |
| :--- | :--- | :--- |
| PostgreSQL 18 | 322 | 2,637 |
| CockroachDB 26.4, one machine | 19 | 131 |

**What it doesn't tell us:** how CockroachDB does on several machines, which is what it is made for. We used its default settings.

## 3. Database Access
Orders placed inside one program, without HTTP. The rules are those of our 28 tables, which each tool read from the database.

| | Orders per second, one concert | Orders per second, 20 concerts | Check rules kept |
| :--- | :--- | :--- | :--- |
| Kysely 0.29 | 289 | 1,228 | It doesn't describe tables |
| Drizzle 0.45 | 218 | 901 | 45 of 45 |
| Prisma 7.10 | 145 | 160 | 0 of 45 |

- Drizzle read one index wrongly, so we write the tables by hand instead of importing them.
- A query that runs often must be prepared once. That made Drizzle's concert page about two to three times as fast.
- Prisma 8 was a week old, so we didn't test it.

## 4. Backend
Concert pages through GraphQL, with Drizzle. Two runs each. The last column is a mix of 1,200 requests per second, a tenth of them orders.

| | Concert pages per second | 95% of the mix within |
| :--- | :--- | :--- |
| Node.js alone, Apollo Server 6 | 4,414 and 4,559 | 11 and 13 ms |
| Express 5, Apollo Server 6 | 2,594 and 2,851 | 65 and 33 ms |
| NestJS 12, Apollo Server 5 | 1,820 and 2,766 | 713 and 59 ms |

In the slowest run, NestJS didn't reach 1,200 per second. It had reached about 800 in earlier runs that day.

## 5. Behaviour
We tried these with NestJS, Drizzle, pg-boss 12 and PostgreSQL in Docker Compose. The first two also worked with Express and Apollo Server 6.

| We tried | What happened |
| :--- | :--- |
| A concert page, asked by the ID of its query | The answer may be cached for 5 seconds |
| A query we don't know | Refused |
| One order, sent twice with the same key | The same order came back |
| An order for more tickets than there are | Refused, and no order or job was saved |
| A job that fails | It ran again, and succeeded |
| Killing the worker while it sent a message | Another worker sent it 13 seconds later, with short settings. With the default settings, it hadn't recovered after 45 seconds |
| An error in a query | Apollo Server showed the query to the caller. We must switch that off |

One worker on one core finished 427 empty jobs per second.
