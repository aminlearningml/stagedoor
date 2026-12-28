# ADR-002: Which Parts the System Has

**Status:** Accepted

**Partly replaced:** ADR-005 adds three modules and a waiting room, and changes the organiser dashboard and the limit to email. Where the two differ, ADR-005 wins.

## The Question
[ADR-001](001-first-scope-and-load.md) says what we build first, and for how much load. Now we choose the parts: what each one does, which data it keeps, and how the parts talk to each other. The boundaries must keep rebuilding a part cheap, and must allow scaling out later without paying for it now.

## The Decision
1. **Backend:** a **modular monolith**. It is one program that we deploy as a whole, split inside into modules that call each other only through a public interface.
2. **Data:** one database. Each module owns its tables, and no module reads or writes another's.
3. **Communication:** **synchronous calls**: the caller asks and waits for the answer. Emails are the exception, and are sent in the background.
4. **Payment and email:** two small programs that simulate the outside providers, and that we can make slow or let fail.
5. **Type safety:** one API contract is the source of truth for the types on both sides of the network.

## The Parts

```
Browser
   |
Web app   (customer area + organiser dashboard)
   | HTTP API
Backend   [ Identity | Catalog | Inventory | Orders | Notifications ]
   |                                          | HTTP       | HTTP
   |                                       Payment       Email
   |                                       simulator     simulator
Database  (each module owns its own tables)
```

| Module | What it does | Data it keeps |
| :--- | :--- | :--- |
| **Identity** | Signs users in, and knows which organiser they work for | Users, organisers and their staff, credentials, sessions |
| **Catalog** | Creates, publishes and finds concerts | Concerts, prices |
| **Inventory** | Holds and issues tickets | Stock, holds, issued tickets |
| **Orders** | Guides a purchase from hold to payment to ticket | Orders, payments, refunds |
| **Notifications** | Sends emails, such as an order confirmation, and tracks each one: sent, delivered, bounced or failed | Messages, delivery status, attempts |

**Inventory alone guards the invariant** of ADR-001: the same ticket is never sold twice, and we never sell more tickets than there are. A rule with one home is easier to test and harder to break.

The web app reaches the data only through the backend's API. The organiser API of Phase 3 and the MCP server of Stage 2 can use the same modules.

### Users
- **Anyone can buy a ticket,** also as a **guest**, without signing up.
- **An organiser is a company.** Several users can work for it, each as an owner or as staff.
- **Signing in** works with a password first. Other ways can follow later.

**Authentication** (who are you?) has one home: Identity. **Authorisation** (may you do this?) is checked by the module that owns the data. For example, Catalog lets users change only the concerts of the organiser they work for.

The [brief](../brief/one-page-brief.md) promises that a visitor can try everything without signing up, and the [roadmap](../00-roadmap.md) rules out real personal data. So there are **ready-made demo accounts**, for organisers too. A visitor who wants to try signing up uses a made-up address. The emails to verify it or to reset a password go to our email simulator.

### A Purchase in Three Steps
1. In one short transaction, Orders creates the order and Inventory holds the tickets.
2. Orders asks for the payment, with no transaction open.
3. In a second short transaction, Inventory turns the hold into tickets, Orders marks the order as paid, and Notifications saves the confirmation email.

**Refunds** are always for the full amount. We refund when the hold is gone by the time the payment succeeds, and when a concert is cancelled. Partial refunds can follow later.

A transaction may span several modules, but each module still changes only its own tables, through its public interface.

**Why not one transaction:** all standing tickets of a concert share one stock row, so its updates run one after another. If we locked that row during a payment of 2 seconds, we could sell only one order every 2 seconds.

### Emails in the Background
A slow email must not slow down a purchase, and a paid order must not lose its email. So step 3 only **saves** the email, in the same transaction as the paid order. A background worker in the backend then sends it, tries again if that fails, and records what happened. This pattern is called a **transactional outbox**, and it needs no message broker.

An email can arrive twice if the worker stops right after sending it. We accept that, because a second confirmation does no harm.

The email simulator can accept, delay or bounce a message. Nothing is sent to a real address.

### Types Across the Network
The compiler can't check what arrives over a network. So:
- The web app's types are **generated** from the API contract.
- A check fails when the backend and the contract differ.
- The backend **validates** every request at runtime, because a caller can send anything.

## Is One Database Enough?
These are back-of-the-envelope estimates. **The inputs are assumptions, not measurements.**

### Data Volume

| What | Calculation | Rows per year |
| :--- | :--- | :--- |
| Orders | 100,000 visits per day × 3% that buy × 365 days | about 1.1 million |
| Tickets | 1.1 million orders × 2 per order | about 2.2 million |
| Numbered seats (Phase 3) | 100 concerts × 100,000 seats | 10 million |
| Users | At most one new user per order | about 1.1 million |
| Emails | About one per order | about 1.1 million |
| **Total** | | **about 15.5 million** |

At 1 KB per row, including indexes, that is about **16 GB per year**. It fits on one machine.

### Contention

| Step | Calculation | Result |
| :--- | :--- | :--- |
| Updates for completed orders in a rush | 28 orders per second × 1 (to hold; confirming doesn't change the stock) | about 28 per second |
| Updates for abandoned holds | 28 × 2 abandoned holds per order × 2 (one to hold, one to release) | about 112 per second |
| **Updates needed** | 28 + 112 | **about 140 per second** |
| Limit of one stock row | 1 second ÷ 5 ms that each update locks the row | about 200 per second |

On paper, even a rush on one concert fits. The "sudden rush" lab measures whether that is true.

## The Options

| Choice | We chose | Instead of | What our choice costs |
| :--- | :--- | :--- | :--- |
| **Backend** | Modular monolith: one deployment, and calls between modules stay inside one program | **Microservices:** each module is deployed and scaled separately, but every call between them can fail or be slow | We can't scale one module on its own |
| **Data** | One database with table ownership: one thing to run and back up | **A database per module:** stronger isolation, but more to run | All modules share its capacity and its outages |
| **Communication** | Synchronous calls: easy to follow and to debug | **Asynchronous events through a message broker for everything:** absorbs peaks, but adds a part, and data is briefly out of date | A slow part slows down its caller |
| **Emails** | A transactional outbox: the email is saved with the order, and sent in the background | **Sending it during the purchase:** simpler, but a slow or failed email delays or breaks the purchase | A background worker, and sometimes a second copy |
| **Payment and email** | Separate simulators: they show real network problems, such as a timeout | **Fake functions in the backend:** simpler, but they never fail the way a network does | Two more small programs to run |
| **Users** | Identity as its own module, from the start | **No users, only orders that open with a secret code:** less to build, but adding users later changes every module | More to build before the first ticket is sold |
| **Types** | Generated from the contract, and validated at runtime | **Types written by hand on both sides:** no extra step, but they drift apart unnoticed | A generation step in the build |

## What Follows
- **A check must guard the module boundaries,** because nothing else stops one module from using another's tables. We build it together with the first modules.
- **We can split off a module later,** because its data and interface are already separate. The transactions it shares with other modules would need a new design, and that is the main cost. A measurement has to show the need first.
- **Passwords and sessions need care.** The tech stack decision compares building sign-in ourselves with using an existing product.
- **Still open, each to be decided on its own:**
  - the entities and their relationships (the ERD), including how we store a guest
  - how a retry never charges a customer or issues a ticket twice (**idempotency**)
  - the API style, such as REST or GraphQL. The rule about types needs a contract, and both can have one.
- **The tech stack decision** picks the database product and the tools, and decides whether the web app gets its own server layer (a backend-for-frontend).
