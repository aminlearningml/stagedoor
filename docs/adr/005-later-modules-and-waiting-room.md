# ADR-005: Later Modules and a Waiting Room

**Status:** Accepted

## The Question
[ADR-002](002-parts-of-the-system.md) split the backend into five modules. While we designed the data, we found work that has no home yet: images, paying organisers, and questions from customers. We also asked what happens in a rush, when far more people arrive than we can serve. Which parts do we add, and when do we build them?

## The Decision
1. **Three more modules,** in the same program: Files, Billing and Support.
2. **Notifications covers every channel,** not only email.
3. **One dashboard for everyone.** Your role decides which components you see.
4. **A waiting room for rush hours,** as a separate app with its own storage.
5. **Still one database** for the marketplace.

This replaces the module list of ADR-002, its separate organiser dashboard, and its limit to email. Everything else in ADR-002 stays.

## The Picture

```
Browser  -- only in a rush -->  Waiting room   (separate app, own storage)
   |                                 |
   |  <------- a pass, when it is your turn
   |
Web app    (one dashboard, components per role)
   | HTTP API
Backend    (one program)
   |       [ Identity | Catalog | Inventory | Orders | Notifications ]
   |       [ Files | Billing | Support ]
   |
Database   (one, and each module owns its own tables)
```

The payment and email simulators of ADR-002 stay as they are. We left them out of the picture.

## The Modules

| Module | What it does | Built in |
| :--- | :--- | :--- |
| **Identity, Catalog, Inventory, Orders** | The same as in ADR-002 | Phase 2 |
| **Notifications** | Tells people something, and tracks whether it arrived | Phase 2: email. Other channels, such as SMS, later |
| **Files** | Stores images, exports and documents, and removes them when they can go | Phase 3 |
| **Billing** | Keeps what we owe each organiser, and pays them out (simulated) | Phase 3 |
| **Support** | Keeps customers' questions and our answers | Phase 3 |

**We don't make nano services,** which are services so small that they mostly wait for each other. All eight modules run in one program and call each other as normal functions, so there are no network requests between them. A module becomes a separate app only when a measurement shows that it has to.

**A new channel changes only Notifications.** Orders says "tell Ana that her concert moved", and doesn't know whether that becomes an email or an SMS. Other channels are simulated, like email, and use the same outbox.

## The Waiting Room
**The problem:** all buyers of one standing area change the same number, the tickets that are left. They do that one after another. In [a small trial](../research/one-concert-trial.md), more buyers at once made it slower:

| Situation | Orders held per second |
| :--- | :--- |
| One concert, 40 buyers at once | about 270 |
| One concert, 100 buyers at once | about 180 |
| 20 concerts, 40 buyers at once | about 2,800 |

ADR-002 estimates 140 changes per second for one concert in a rush. That fits, but without much room. A bigger database or one per module doesn't help, because the buyers still wait for the same number.

**The solution:** let in only as many people as we can serve.
1. Ana opens a very popular concert, and gets a place in the queue.
2. When it is her turn, the waiting room gives her a **pass** that works for a short time.
3. The backend takes a new order for that concert only with a valid pass. It can check the pass itself, without asking the waiting room.

A retry of an order that already exists needs no new pass. Otherwise Ana could lose her order because her pass ran out.

**Why a separate app:** it has to stay up when the backend is busy, so it shares neither the backend's program nor its database.

**We build it in the "sudden rush" lab,** as [ADR-001](001-first-scope-and-load.md) planned. We start small, and that lab measures whether we need it. The marketplace works without it, and it is off for a normal concert.

Two more steps wait for a measurement too: running more copies of the backend, and answering people who only look from a **cache** (a saved copy). The number of tickets on screen can then be slightly old. A purchase always checks the real number.

## The Options

| Choice | We chose | Instead of | What our choice costs |
| :--- | :--- | :--- | :--- |
| **New work** | Three modules in the same program | **Separate services:** each scales alone, but every call between them can fail or be slow | We can't scale one module on its own |
| **A rush** | A waiting room in front | **Selling as a separate app with its own database:** looking and selling no longer slow each other down, but prices must be copied, and one concert keeps the same limit | One more app to run. If it is down in a rush, nobody new gets in |
| **Data** | One database | **A database per module:** each scales alone, but an order and its hold are no longer saved together, so we must undo half-finished purchases | All modules share its capacity and its outages |

## What Follows
- **[ADR-003](003-data-model.md) (data) and [ADR-004](004-idempotent-purchases.md) (retries) stay valid.** Phase 2 needs only the first five modules, and an order and its hold are still saved in one transaction.
- **The RFC of the lab decides the details,** such as who goes first, how long a pass works, and how many people we let in.
- **We look at this decision again when the "sudden rush" lab has its results,** or earlier if a measurement shows one of these:

| What we see | What we consider |
| :--- | :--- |
| One concert has to sell faster than one number allows | Splitting that number into parts, such as 10 |
| People who look slow down people who buy, even with a cache | Inventory and Orders as a separate app with their own database |
| Several big concerts together are too much for one database | A database per group of concerts |
