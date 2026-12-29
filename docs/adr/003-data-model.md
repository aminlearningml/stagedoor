# ADR-003: The Data Model

**Status:** Accepted

## The Question
[ADR-001](001-first-scope-and-load.md) says what customers and organisers can do. [ADR-002](002-parts-of-the-system.md) splits the backend into five modules. Now we decide **which data we keep, how it hangs together, and which rules the database itself guards**.

A new table is cheap to add later. Changing the meaning of a table that already holds orders is not. So we thought about the later phases now, and build only what Phase 2 needs.

## The Ten Tables That Matter
Whoever understands these ten understands the model. The other tables add details to them.

```mermaid
erDiagram
    direction LR
    Organization ||--o{ MusicEvent : organises
    MusicEvent ||--o{ Offer : sells
    Offer ||--|| Stock : "is counted by"
    MusicEvent ||--o{ Order : "is bought in"
    User ||--o{ Order : places
    User ||--o{ Message : receives
    Order ||--o{ Payment : "is paid by"
    Order ||--|| Reservation : "holds places with"
    Reservation ||--o{ Ticket : becomes
```

**How to read it:** the side with the crow's foot is "many". One MusicEvent sells many Offers.

| Table | What it is |
| :--- | :--- |
| **User** | Anyone who uses Stagedoor: a customer, a guest, or someone who works for an organiser |
| **Organization** | An organiser, or Stagedoor itself |
| **MusicEvent** | A concert |
| **Offer** | A ticket type with its price, such as "Standing, €50" |
| **Stock** | How many tickets of that type are left |
| **Order** | One purchase, for one concert |
| **Reservation** | Holds the tickets while someone pays |
| **Payment** | One attempt to pay |
| **Ticket** | Lets one person in |
| **Message** | An email, and whether it arrived |

Most names come from [schema.org](https://schema.org/), as our [conventions](../conventions.md) say. On a screen we still say concert, ticket type and organiser.

## Ana Buys Two Tickets
1. **She chooses.** The concert is a MusicEvent. "Standing, €50" is an Offer. Its Stock says that 200 tickets are left.
2. **She presses Buy.** We save an Order of €100 and a Reservation, and the Stock goes from 200 to 198. This is one **transaction**: either everything is saved, or nothing is. Nobody else can buy those two places now.
3. **She pays.** We save a Payment before we call the payment simulator. If the connection breaks, we can ask what happened, so she never pays twice.
4. **The payment succeeds.** The Order becomes paid, the Reservation is confirmed, two Tickets are made, and a Message with her confirmation is put in line. Again in one transaction.

| What if … | Then |
| :--- | :--- |
| **She doesn't pay in time?** | The Reservation is released, the Order expires, and the Stock goes back to 200 |
| **Her payment arrives after that?** | She gets a full Refund |
| **She clicks twice?** | The second click finds the first Order |
| **She has no account?** | She is a User of the kind "guest". A link in her email opens the order again |
| **The email doesn't arrive?** | The Message says "bounced". She corrects the address on the order page and sends it again. From Phase 3, Support can do that too |
| **The concert is cancelled?** | Sales stop, holds are released, tickets are cancelled, and every payment is refunded once |
| **The concert moves?** | Tickets stay valid, and everyone with an order gets a Message |

## The Decisions Behind It

| We chose | Because | Instead of | What it costs |
| :--- | :--- | :--- | :--- |
| **A guest is a User without a password** | Every order works the same | An order without a user | Unused guests that we clean up |
| **An organiser is a company** with one or more users | A colleague can take over | One user who is the organiser | Every change needs a check of the user's organisation |
| **Rights come from roles (RBAC).** Roles and permissions are in tables, and the code checks the permission | A new role needs no new code. One dashboard shows each user the parts their role allows | Roles written in the code | A lookup on every request |
| **One order is for one concert,** with several ticket types | Cancelling a concert refunds exactly its own orders | A cart with several concerts | Two concerts are two orders |
| **A counter per ticket type,** and ticket types can share places | Simple and fast enough. Adult and child tickets can share 5,000 standing places | A row for every place | Buyers for one concert change the same row one after another |
| **Each ticket has its own status** | One ticket of an order can be cancelled, or used at the entrance, while the others stay valid | Only the reservation has a status | More rows to change when a concert is cancelled |
| **Only the ID between modules.** Inside a module we use foreign keys | A module can change its tables, or move out, on its own | Foreign keys everywhere | A bug can save a wrong ID |
| **One table for messages on every channel** | Email comes first. SMS or push is then a new value, not a new design | A table for emails only | One extra table for the reason of a message |

**A reservation stays "confirmed" when a ticket is cancelled.** It says what was agreed, and the ticket says if it is still valid. So no two statuses have to agree.

## The 28 Tables of Phase 2

| Module | Main tables | Tables with details |
| :--- | :--- | :--- |
| **Identity** | User, Organization | Credential, Session and GuestAccessToken (getting in). Role, Permission, RolePermission and OrganizationRole (what someone may do, and where). AuditEntry (who changed what) |
| **Catalog** | MusicEvent, Offer | Place (the venue), MusicGroup (the artist), MusicEventPerformer (who plays), MusicEventChange (a cancelled or moved concert) |
| **Inventory** | Stock, Reservation, Ticket | StockPool (the places that ticket types share), ReservationItem (how many of each type) |
| **Orders** | Order, Payment | OrderItem (the ticket types and their price at that moment), Refund |
| **Notifications** | Message | Notification (what someone must hear), MessageHistory (each attempt, and what the email provider reported) |

There are four roles to start with. **Owner** and **staff** work for an organiser. Staff can't cancel a concert or refund an order, but an owner can. **Support** and **admin** work for the platform, and an admin can do both for any organiser. A customer needs no role.

The [complete design](../research/complete-data-model.md) lists the fields of these tables, and 51 more tables for later, such as numbered seats, merch, discount codes and payouts. It shows that Phase 2 can grow without changing what a row means. The RFC of each feature decides the exact fields.

## How Each Status May Change

| Table | Changes |
| :--- | :--- |
| **MusicEvent** | scheduled → postponed → rescheduled. Each of them can become cancelled. Whether it is published is a separate date |
| **Reservation** | hold → confirmed, or hold → released |
| **Order** | paymentDue → paid → cancelled, or paymentDue → expired or cancelled |
| **Payment** | open → complete, declined or cancelled |
| **Refund** | open → complete, or open → failed → open when we try again |
| **Ticket** | valid → cancelled. From Phase 3 also valid → used |
| **Message** | queued → sending → sent → delivered or bounced. After too many attempts: failed. Bounced or failed → queued when it is sent again |
| **Organization** | pending → active → suspended → active. A pending organiser can prepare a concert, but not sell |

**The status decides, not the clock.** A hold that is late but not yet released still has its tickets, so paying for it is safe.

## What the Database Guards
A rule in the database holds even when our code has a bug, or when two requests arrive together.

- We never sell more tickets than there are: a counter can't go below zero.
- One order, however often someone clicks: the key of a purchase (the **idempotency key**) is unique per customer.
- One payment per order: only one can be open or complete, in the currency of the order.
- We never refund more than was paid.
- One account per email address, and one message per person for each thing that happened.
- An organiser's user can never get a role of the platform.

**Our code and tests guard the rest,** such as IDs that point to another module, and at most 100,000 tickets per concert.

**Two rules for every purchase:**
- **Save or lock the Order first, and change the Stock last.** Otherwise someone who clicks twice can hear "sold out" while they have the last tickets.
- **Change several Stock rows in a fixed order, and their pool after them.** Otherwise two purchases can wait for each other forever (a **deadlock**).

**For a cancelled concert:** first stop the sales, then release the holds, then cancel the tickets and refund. In another order, a purchase in between could be missed.

## Is It Fast Enough?
In [our trial](../research/data-model-trial.md), the database could hold tickets for 284 orders per second for one concert. That was with 40 buyers at once, and 1 ms of network time added to each step. ADR-002 expects about 140 changes to a counter per second in a rush. The counter of a single concert is the limit, and with 100 simultaneous buyers it was slower: 189. So more buyers at once don't mean more sales, and a waiting room in front can help. That needs its own ADR.

## Personal Data
We design as if real customers used it, so the GDPR (the European privacy law) applies.
- Names and addresses are in as few tables as possible: User and Message. Other tables store the ID.
- An organiser sees its orders, but no email addresses.
- We don't record who opens an email.
- When someone deletes their account, we erase their name and address after their last concert. The orders stay.

## What Follows
- **The tech stack needs** a database with transactions, and with unique rules on only some of the rows.
- **We estimate about 27 million rows a year,** instead of the 15.5 million in ADR-002, because a purchase that isn't paid also leaves rows. It still fits one database. We clean up unpaid orders.
- **Still open, and only for Phase 3:** the fees, and the exact rules for refunds of merch.
- **Three modules come in Phase 3:** Files, Billing and Support. That changes ADR-002, so it needs its own ADR.
- **Decided on its own:** how a retry never charges or issues twice.
