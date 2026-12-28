# ADR-003: The Data Model

**Status:** Proposed

## The Question
[ADR-001](001-first-scope-and-load.md) says what customers and organisers can do. [ADR-002](002-parts-of-the-system.md) splits the backend into five modules. Now we decide **which data each module keeps, how the tables relate, and which rules the database itself guards**.

A table is cheap to add later. Changing the shape of a table that already holds orders is not. So we thought through every journey first: buying as a guest, signing up, selling, a declined or late payment, an email that bounces, a postponed or cancelled concert, and a deleted account. Then we compared the result with [schema.org](https://schema.org/), a shared vocabulary for describing things such as events, offers and orders, to see what we had missed.

## The Decision
1. **People:** everyone is a **user**. A guest is a user without a password. An organiser is a company with one or more users.
2. **Orders:** every order belongs to one user, and can hold several ticket types.
3. **Stock:** one counter for each ticket type.
4. **Links:** foreign keys inside a module. Between modules, only the ID.
5. **Refunds:** always the whole payment, for now.
6. **Emails:** each one is saved, and we record whether it arrived.
7. **Names:** we keep our own words, and translate them to schema.org at the border of the system.

## The Tables

```mermaid
erDiagram
    direction LR
    User ||--o{ Credential : has
    User ||--o{ Session : has
    User ||--o{ OneTimeToken : has
    User ||--o{ AuditEntry : causes
    User ||--o{ Membership : has
    Organiser ||--|{ Membership : has
    Organiser ||..o{ Concert : organises
    Venue ||--o{ Concert : hosts
    Concert ||--o{ ConcertPerformer : has
    Performer ||--o{ ConcertPerformer : "plays in"
    Concert ||--o{ TicketType : offers
    TicketType ||..|| Stock : "is counted in"
    TicketType ||..o{ OrderItem : in
    User ||..o{ Order : places
    Order ||--|{ OrderItem : contains
    Order ||--o{ Payment : "is paid by"
    Payment ||--o| Refund : "may get"
    Order ||..|| Hold : reserves
    Hold ||--|{ HoldItem : contains
    Stock ||--o{ HoldItem : "is taken by"
    HoldItem ||--o{ Ticket : becomes
    User ||..o{ Email : receives
    Email ||--o{ EmailEvent : has
```

**How to read it:** a crow's foot means "many", a circle means "maybe none". A solid line is a foreign key. A dotted line crosses a module border, so only the ID is stored.

Every table also has an ID and the time a row was created. We leave those out below.

### Identity: who someone is, and what they may do

| Table | What it keeps |
| :--- | :--- |
| **User** | Kind (guest or registered), name, email address, when it was verified, status |
| **Credential** | A way to sign in. First a hashed password, later others, such as Google |
| **Session** | A hashed token, when it expires, when it was revoked |
| **OneTimeToken** | A hashed token that works once: to verify an address, reset a password, or open a guest's order |
| **Organiser** | The company's name |
| **Membership** | Which user works for which organiser, as owner or staff |
| **AuditEntry** | Who did what, such as changing a price. We can't recreate this later, so we keep it from the start |

### Catalog: what is for sale

| Table | What it keeps |
| :--- | :--- |
| **Venue** | Name, address, city, country, time zone |
| **Performer** | The name of an artist or band |
| **ConcertPerformer** | Who plays at which concert, and in which order. The first one is the headliner |
| **Concert** | Its organiser and venue, name, description, when the doors open, when it starts and ends, the earlier start if it moved, when sales start, status |
| **TicketType** | Its concert, a name such as "Standing", a price in whole cents, and its currency. For now that is always the euro |

### Inventory: how many are left, and who has them

| Table | What it keeps |
| :--- | :--- |
| **Stock** | For one ticket type: the total, how many are available, and whether sales are open |
| **Hold** | Its order, status, and when it expires |
| **HoldItem** | A ticket type and a quantity |
| **Ticket** | Its hold item, a number within that item, a unique code, status |

### Orders: who is buying, and did they pay

| Table | What it keeps |
| :--- | :--- |
| **Order** | Its user, idempotency key, currency, status |
| **OrderItem** | A ticket type, a quantity, and the price at that moment, because prices can change |
| **Payment** | One attempt to pay: amount, status |
| **Refund** | Its payment, amount, reason, status |

### Notifications: which email went out, and did it arrive

| Table | What it keeps |
| :--- | :--- |
| **Email** | Its user, the address at that moment, the template, a key that prevents duplicates, status, number of attempts |
| **EmailEvent** | What the email provider reported, such as "delivered" or "bounced" |

We don't track whether someone opens an email or clicks in it, for their privacy.

## How Each Status May Change

| Table | Changes |
| :--- | :--- |
| **User** | Kind: guest → registered. Status: active → disabled → active, and either one → deleted |
| **Concert** | draft → published → postponed → published again with a new date. A published or postponed concert can become cancelled |
| **Stock** | open → stopped, and open again when a postponed concert gets a new date |
| **Hold** | held → confirmed, or held → released |
| **Ticket** | valid → cancelled |
| **Order** | open → paid → refunded, or open → cancelled |
| **Payment** | open → paid, declined or cancelled |
| **Refund** | open → refunded |
| **Email** | queued → sent → delivered or bounced, or queued → failed |

**The status of a hold decides, not the clock.** The expiry time only tells a background job which holds to release. A hold that is late but not yet released still has its tickets, so confirming it is safe.

## Who Guards Which Rule
A rule in the database holds even when our code has a bug or two requests arrive together. So we put a rule there whenever we can.

| The database guards | How |
| :--- | :--- |
| We never sell more tickets than there are | Available stays between 0 and the total |
| An order is placed once, and has one hold | The idempotency key is unique per user, and the hold's order ID is unique |
| A hold gets its tickets once | The ticket number is unique within its hold item |
| An order has at most one payment that is open or paid | A unique constraint on only those rows |
| A payment is refunded at most once | The refund's payment ID is unique |
| A registered email address is used once | A unique constraint on only registered users |
| An email is saved once, and its events count once | Unique keys |

| Our code and tests guard | Why not the database |
| :--- | :--- |
| At most 100,000 tickets per concert, and 10 per order | The sum of several rows |
| IDs that point to another module | No foreign keys there |
| An organiser always has an owner | The database can't easily say "at least one" |

**Two rules for the code that places an order,** both found in [a trial](../research/data-model-trial.md):
- **Save the order first, then the hold, and lower the stock last.** Otherwise a retry can hear "sold out" while that customer has the tickets.
- **Lower the stock of several ticket types in a fixed order.** Otherwise two orders can wait for each other forever, which is called a **deadlock**.

## Four Journeys

**A guest buys.** When checkout opens, we create a user of the kind "guest" with a session. The guest fills in an email address and orders like anyone else. A link in the ticket email opens the order later. A guest who signs up keeps the same row and its orders. If the address already has an account, sign-up is refused.

**A concert is cancelled.**
1. Catalog marks the concert as cancelled and asks Inventory to stop its sales.
2. A background job in Orders notices this. It asks Inventory to release the open holds and cancel the tickets.
3. The job refunds each payment once and saves an email for each customer.

Catalog never calls Orders, because Orders already calls Catalog. Calls in both directions would tie the two together.

**A concert is postponed.** Catalog changes the status and asks Inventory to stop its sales. When there is a new date, we keep the earlier one next to it, and sales can open again. The tickets stay valid, and each customer gets an email both times.

**A user deletes their account.** We erase the name and the email address, also from the emails we saved, and end every session. The orders stay, because the organiser's sales must still add up.

## Compared with schema.org
Search engines and AI apps can read schema.org. If a concert page describes itself that way, they know what is on sale. So our model must be able to fill in the types that match ours.

| Ours | schema.org | How it maps |
| :--- | :--- | :--- |
| **Concert** | [MusicEvent](https://schema.org/MusicEvent) | Published is `EventScheduled`, or `EventRescheduled` when it has an earlier date. Postponed is `EventPostponed`, cancelled is `EventCancelled` |
| **Venue** | [Place](https://schema.org/Place) | The concert's `location` |
| **Performer** | [Person](https://schema.org/Person) or [MusicGroup](https://schema.org/MusicGroup) | The concert's `performer` |
| **Organiser** | [Organization](https://schema.org/Organization) | The concert's `organizer` |
| **TicketType** and **Stock** | [Offer](https://schema.org/Offer) | `price`, `priceCurrency`, `validFrom` (when sales start), and `availability`, such as `InStock` or `SoldOut` |
| **User** | [Person](https://schema.org/Person) | The order's `customer` |
| **Order** and **OrderItem** | [Order](https://schema.org/Order), [OrderItem](https://schema.org/OrderItem) | Open is `OrderPaymentDue`, cancelled is `OrderCancelled`. Paid and refunded have no exact match |
| **Hold** | [Reservation](https://schema.org/Reservation) | Held is `ReservationHold`, confirmed is `ReservationConfirmed`. Released has no exact match |
| **Ticket** | [Ticket](https://schema.org/Ticket) | The ID is `ticketNumber`, the code is `ticketToken`. Seats become `ticketedSeat` in Phase 3 |
| **Payment** | [PaymentStatusType](https://schema.org/PaymentStatusType) | Paid is `PaymentComplete`, declined is `PaymentDeclined`. It describes an invoice, not one attempt, so open and cancelled stay ours |
| **Email** | [EmailMessage](https://schema.org/EmailMessage) | We don't publish these |

**What the comparison added:** performers, the address and country of a venue, the description, door time and end time of a concert, a currency next to each price, and a concert that moves to another date.

**Why we don't copy schema.org's names and statuses:** it is made for describing things to others, not for storing them. It has no session, stock or idempotency key, and no way to say that the outcome of a payment is unknown.

## The Options

| Choice | We chose | Instead of | What our choice costs |
| :--- | :--- | :--- | :--- |
| **Guests** | A user without a password: every order works the same | **An order without a user:** fewer rows, but every feature handles two kinds of orders | Unused guests that we must clean up |
| **Organisers** | A company with members: a colleague can take over | **A user who is an organiser:** one table less, but a company can't share an account safely | A membership check on every change |
| **Order contents** | Several ticket types: one payment, and one yes or no for everything | **One ticket type per order:** two tables less, but changing it later means migrating every order | More tables, and the fixed order above |
| **Stock** | A counter per ticket type: simple, and one row for 50,000 tickets | **A row per ticket:** buyers rarely wait for each other, but there is far more data | Buyers of one ticket type change the same row one after another |
| **Names** | Our own words, translated at the border: a ticket type is called a ticket type | **schema.org's names in our tables:** no translation, but a ticket type becomes an "offer", and half of our tables have no match | A translation to keep up to date |
| **Links between modules** | Only the ID: a module can change or move its tables alone | **Foreign keys everywhere:** the database refuses every wrong ID, but ties the modules together | A bug can save a wrong ID |

**Why IDs only is safe enough:** we never delete a row that another module points to. A concert becomes "cancelled", and a user loses only their personal data. A hold item also has a foreign key to its stock, so an order for an unknown ticket type fails. If wrong IDs still turn up, we can add the foreign keys later, after cleaning up the wrong ones.

## What Follows
- **We design all 22 tables now, but build them in small steps.** The RFC of each feature adds the exact columns and indexes.
- **The tech stack decision needs a database with transactions and with unique constraints on only some of the rows.** Not every database has the second.
- **Added later:** numbered seats and API keys for organisers (Phase 3), access for AI apps (Stage 2), and partial refunds.
- **Decided on its own:** how a retry or a crash never charges twice or issues a ticket twice (idempotency).
- **We look at the counter again** if the "sudden rush" lab shows that buyers wait too long for each other.
