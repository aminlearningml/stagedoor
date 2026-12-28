# ADR-003: The Data Model

**Status:** Proposed

## The Question
[ADR-001](001-first-scope-and-load.md) says what customers and organisers can do. [ADR-002](002-parts-of-the-system.md) splits the backend into five modules. Now we decide **which data each module keeps, how the tables relate, and which rules the database itself guards**.

A table is cheap to add later. Changing the shape of a table that already holds orders is not. So we thought through every journey first, for customers, organisers and the platform: buying, selling, everything that can change after the sale, and what happens when something fails.

## The Decision
1. **People:** everyone is a **user**. A guest is a user without a password. An organiser is a company with one or more users.
2. **Rights:** role-based access control (**RBAC**). A user gets a role in an organisation, and a role has permissions.
3. **Orders:** every order belongs to one user and is for one concert. It can contain several ticket types.
4. **Stock:** one counter for each ticket type.
5. **Links:** foreign keys inside a module. Between modules, only the ID.
6. **Refunds:** always the whole payment, for now.
7. **Discounts:** a code lowers the price of a whole order. A ticket type itself is never free.
8. **Emails:** each one is saved, and we record whether it arrived.
9. **Personal data:** we keep as little as we can, in as few places as we can.
10. **Names:** tables, properties and statuses follow [schema.org](https://schema.org/), a shared vocabulary for things such as events, offers and orders. We use our own name only where schema.org has none, or means something else.

## The Words
In a text or on a screen we say what people say. In tables, code and the API we use the name on the right.

| We say | Name |
| :--- | :--- |
| Concert | **MusicEvent** |
| Venue | **Place** |
| Artist or band | **MusicGroup**, which can also be a solo musician |
| Organiser | **Organization**, linked to a concert as its `organizer` |
| Working for an organiser | **OrganizationRole** |
| Ticket type | **Offer** |
| Hold | **Reservation** |
| Email | **EmailMessage** |

Order, OrderItem and Ticket are already schema.org names. These are our own, because schema.org has no match: User, Credential, Session, OneTimeToken, AuditEntry, EventPerformer, EventChange, Role, Permission, RolePermission, Stock, ReservationItem, DiscountCode, OrderHistory, Payment, Refund and EmailEvent.

**Why User and not Person:** a user is an account that can sign in. schema.org's Person describes a human, and has no guests or sessions.

## The Tables

```mermaid
erDiagram
    direction LR
    User ||--o{ Credential : has
    User ||--o{ Session : has
    User ||--o{ OneTimeToken : has
    User ||--o{ AuditEntry : causes
    Organization |o--o{ AuditEntry : "is about"
    User ||--o{ OrganizationRole : has
    Organization ||--|{ OrganizationRole : has
    Role ||--o{ OrganizationRole : "given in"
    Role ||--|{ RolePermission : has
    Permission ||--o{ RolePermission : in
    Organization ||..o{ MusicEvent : organises
    Place ||--o{ MusicEvent : hosts
    MusicEvent ||--o{ EventPerformer : has
    MusicGroup ||--o{ EventPerformer : "plays in"
    MusicEvent ||--o{ EventChange : has
    MusicEvent ||--o{ Offer : has
    MusicEvent ||..o{ Order : "is sold in"
    Offer ||..|| Stock : "is counted in"
    Offer ||..o{ OrderItem : in
    User ||..o{ Order : places
    Order ||--|{ OrderItem : contains
    MusicEvent ||..o{ DiscountCode : "is discounted by"
    DiscountCode |o--o{ Order : "lowers the price of"
    Order ||--|{ OrderHistory : has
    Order ||--o{ Payment : "is paid by"
    Payment ||--o| Refund : "may get"
    Order ||..|| Reservation : has
    Reservation ||--|{ ReservationItem : contains
    Stock ||--o{ ReservationItem : "is taken by"
    ReservationItem ||--o{ Ticket : becomes
    User ||..o{ EmailMessage : receives
    EmailMessage ||--o{ EmailEvent : has
    EmailMessage |o--o{ EmailMessage : "is sent again as"
```

**How to read it:** a crow's foot means "many", a circle means "maybe none". A solid line is a foreign key. A dotted line crosses a module border, so only the ID is stored.

Every table also has an ID and the time a row was created. We leave those out below. Names in `this style` come from schema.org. How they are spelled in the database, such as `start_date`, follows from the tech stack.

### Identity: who someone is, and what they may do

| Table | What it keeps |
| :--- | :--- |
| **User** | Kind (guest or registered), `name`, `email`, when the address was verified, status, and when deletion was asked for |
| **Credential** | A way to sign in. First a hashed password, later others, such as Google |
| **Session** | A hashed token, when it expires, when it was revoked |
| **OneTimeToken** | A hashed token that works once: to verify an address, reset a password, open a guest's order, or accept an invitation. An invitation also has the organisation and the role |
| **Organization** | `name`, its kind (an organiser, or the platform: Stagedoor itself), and its status |
| **OrganizationRole** | Which user has which role in which organisation |
| **Role** | `roleName`, and the kind of organisation it is for |
| **Permission** | One thing that someone may do, such as `event.cancel` |
| **RolePermission** | Which permissions a role has |
| **AuditEntry** | Who did what, in which organisation, such as changing a price. We can't recreate this later, so we keep it from the start |

### Catalog: what is for sale

| Table | What it keeps |
| :--- | :--- |
| **Place** | `name`, `streetAddress`, `addressLocality` (the city), `addressCountry`, time zone, and `maximumAttendeeCapacity` |
| **MusicGroup** | `name` |
| **EventPerformer** | Who plays at which concert, and in which order. The first one is the headliner |
| **MusicEvent** | `organizer`, `location`, `name`, `description`, `doorTime`, `startDate`, `endDate`, `previousStartDate` (if it moved), `image` (an address), `eventStatus`, and a version number |
| **EventChange** | A change that customers must hear about: its kind (cancelled, postponed, new date or new venue), the old and new value, and when everyone was told |
| **Offer** | Its concert, a `name` such as "Standing", `price` in whole cents, `priceCurrency` (always the euro for now), `validFrom` and `validThrough` (when its sales start and end), and a version number |

### Inventory: how many are left, and who has them

| Table | What it keeps |
| :--- | :--- |
| **Stock** | For one offer: the total, how many are available, and whether sales are open |
| **Reservation** | Its order, `reservationStatus`, and when it expires |
| **ReservationItem** | An offer and a quantity |
| **Ticket** | Its reservation item, its position within that item, `ticketToken` (the unique code for the entrance), status |

### Orders: who is buying, and did they pay

| Table | What it keeps |
| :--- | :--- |
| **Order** | `orderNumber` (a short code that people can read out), `customer` (a user), its concert, idempotency key, `priceCurrency`, the discount code and the `discount` at that moment, `orderStatus` |
| **OrderItem** | An offer, `orderQuantity`, and its `name` and `price` at that moment, because both can change |
| **DiscountCode** | Its concert, `discountCode` (what the customer types), a percentage or an amount, when it is valid, how often it may be used, and how often it was |
| **OrderHistory** | What happened to an order and when, such as placed, paid, expired or refunded |
| **Payment** | One attempt to pay: amount, `paymentStatus`, and why it was declined |
| **Refund** | Its payment, amount, reason (from a fixed list), who asked for it, status |

### Notifications: which email went out, and did it arrive

| Table | What it keeps |
| :--- | :--- |
| **EmailMessage** | Its user, `toRecipient` (the address at that moment), the template, the ID of what it is about, a key that prevents duplicates, priority, `dateSent`, status, number of attempts, when to try next, and the earlier email if this one was sent again |
| **EmailEvent** | What the email provider reported, such as "delivered" or "bounced" |

We don't track whether someone opens an email or clicks in it, for their privacy.

## Who May Do What
**A role is a set of permissions, and the code checks the permission, never the role.** So a new role, such as "finance", needs new rows and no new code.

| Dashboard | Role | What it may do |
| :--- | :--- | :--- |
| **Customer** | None needed | See their own orders and tickets |
| **Organiser** | Staff | Create and change concerts, prices and discount codes, add a venue or an artist, see the sales and the orders without email addresses |
| **Organiser** | Owner | The same, and cancel a concert, refund an order and manage the staff |
| **Platform** | Support | Find any order, correct a guest's email address, and send an email again |
| **Platform** | Admin | The same, and cancel any concert, refund any order, correct a venue or an artist, suspend an organiser, disable a user and give platform roles |

- **A role counts only in its own organisation.** An owner of one company can do nothing at another. Only a platform role counts everywhere.
- **Buying needs no role.** Every user can do it, also a guest, an owner or an admin. Seeing an order depends on whose order it is, not on a role.
- **A dashboard only hides what you can't use.** The backend checks the permission on every request, because a caller can skip the web app.
- **Rights are looked up on every request, not stored in the session.** So someone who loses a role loses its rights at once.
- **No permission means no.** Something we forgot to allow is refused.

We build the platform dashboard in Phase 3. The tables are ready for it from the start.

## How Each Status May Change
Statuses in *italics* are ours, because schema.org has no match.

| Table | Changes |
| :--- | :--- |
| **MusicEvent** | *EventDraft* → EventScheduled → EventPostponed → EventRescheduled. Scheduled can also go straight to rescheduled, and a rescheduled concert can move again. All except a draft can become EventCancelled |
| **Reservation** | ReservationHold → ReservationConfirmed → ReservationCancelled, or ReservationHold → *ReservationReleased* |
| **Order** | OrderPaymentDue → *OrderPaid* → *OrderRefunded*, or OrderPaymentDue → OrderCancelled |
| **Payment** | *PaymentOpen* → PaymentComplete, PaymentDeclined or *PaymentCancelled* |
| **Refund** | *open → refunded*, or *open → failed → open* when we try again |
| **Ticket** | *valid → cancelled* |
| **Stock** | *open → stopped*, and open again when a concert gets a new date |
| **EmailMessage** | *queued → sending → sent → delivered or bounced*. From sending it can also go back to *queued* to try again, or to *failed* when we give up |
| **Organization** | *active → suspended → active* |
| **User** | Kind: *guest → registered*. Status: *active → disabled → active*, and either one → *deleted* |

**Where schema.org means something else:**
- **ReservationReleased:** `ReservationCancelled` is for a reservation that was confirmed first. A hold that expires never was.
- **PaymentOpen:** we asked for the money, but don't know the outcome yet. `PaymentDue` means that someone still has to pay.
- **OrderPaid:** `OrderProcessing` and `OrderDelivered` are about preparing and delivering goods.

**A ticket and its reservation must agree.** Cancelling a reservation changes its status and the status of its tickets in one transaction, so nobody can see one without the other. Each ticket has its own status because later one ticket of a reservation can be refunded, or used at the entrance.

**The status of a reservation decides, not the clock.** The expiry time only tells a background job which holds to release. A hold that is late but not yet released still has its tickets, so confirming it is safe.

## Who Guards Which Rule
A rule in the database holds even when our code has a bug or two requests arrive together. So we put a rule there whenever we can.

| The database guards | How |
| :--- | :--- |
| We never sell more tickets than there are | Available stays between 0 and the total |
| An order is placed once, and has one reservation | The idempotency key is unique per customer, and the reservation's order ID is unique |
| A reservation gets its tickets once | A ticket's position is unique within its reservation item |
| An order has at most one payment that is open or complete | A unique constraint on only those rows |
| A payment is refunded at most once | The refund's payment ID is unique |
| A registered email address is used once | A unique constraint on only registered users |
| An email is saved once, and its events count once | Unique keys |
| A price and an amount to pay are more than zero, and an order number is unique | Rules on one table |
| A discount code isn't used too often, and a discount is never more than the price | Used stays between 0 and the maximum, and the discount between 0 and the order's total |
| An organiser's user never gets a platform role | A role and its organisation must be of the same kind, through foreign keys that include the kind |

| Our code and tests guard | Why not the database |
| :--- | :--- |
| At most 100,000 tickets per concert, no more than the venue can hold, and 10 per order | The sum of several rows |
| All tickets of an order are for its concert | The offers belong to another module |
| Orders and reservations agree, such as after an expired hold | The statuses are in two modules |
| IDs that point to another module | No foreign keys there |
| A ticket and its reservation agree | The statuses are in two tables |
| An organiser always has an owner | The database can't easily say "at least one" |

**Two rules for the code that places or cancels an order,** both found in [a trial](../research/data-model-trial.md):
- **Save the order first, then count the discount code, then save the reservation, and change the stock last.** Otherwise a retry can hear "sold out" while that customer has the tickets.
- **Change the stock of several ticket types in a fixed order.** Otherwise two orders can wait for each other forever, which is called a **deadlock**.

## What Can Change After the Sale

| What happens | What the model does |
| :--- | :--- |
| **A price or a ticket type's name changes** | The order keeps what the customer agreed to |
| **More or fewer tickets are for sale** | The total changes. The database refuses a total below what is already held or sold |
| **A ticket type is no longer offered** | Its sales stop, but its row stays, because its tickets are still valid |
| **Two colleagues change the same concert** | The version number shows that the second one started from an old copy, so that change is refused |
| **One order is refunded** | The reservation and its tickets are cancelled, and the stock goes up again, in one transaction. So does the number of times its discount code can be used. The refund follows, for what the customer really paid |
| **A refund fails** | It stays visible as failed, and we try again with the same ID |
| **An organiser is suspended** | Catalog stops offering its concerts. Tickets that were sold stay valid, unless an admin cancels the concert |
| **An email bounces** | The customer sees it with their order and can correct the address. Support can do that too. Sending it again creates a new email that points to the first |
| **The email worker crashes** | Its emails become available again after a short time |
| **50,000 emails wait after a cancellation** | A password reset has a higher priority, so it goes first |

A discount code can lower an order to zero, for example for the press. That order is confirmed at once, without a payment.

## Personal Data
Stagedoor has no real customers, but we design it as if the GDPR, the European privacy law, applies.

| Principle | What the model does |
| :--- | :--- |
| **Keep it in few places** | A name and an email address are only in User and EmailMessage. Other tables store the user's ID |
| **Keep as little as possible** | We don't track who opens an email. The reason for a refund comes from a fixed list, so nobody writes down that a customer is ill |
| **Show it only to who needs it** | An organiser sees its orders, but no email addresses |
| **Let people see and take their data** | Everything about a user can be found through their ID |
| **Erase it when asked** | See the last journey below |
| **Don't keep it for longer than needed** | We clean up guests without orders, old sessions and tokens, and addresses in old emails. The RFCs set how long we keep each one |

## Five Journeys

**A guest buys.** When checkout opens, we create a user of the kind "guest" with a session. The guest fills in an email address and orders like anyone else. A link in the ticket email opens the order later. A guest who signs up keeps the same row and its orders. If the address already has an account, sign-up is refused.

**A customer doesn't pay in time.** A background job in Orders asks Inventory for holds that have expired. In one transaction, Inventory releases the hold and Orders cancels the order. If the customer pays at that same moment, only one of the two succeeds. The customer can start a new order.

**A concert is cancelled.**
1. Catalog marks the concert as cancelled, saves an EventChange and asks Inventory to stop its sales.
2. A background job in Orders finds the EventChange. It asks Inventory to release the open holds and cancel the confirmed reservations with their tickets.
3. The job refunds every completed payment once and saves an email for each customer. It repeats until nothing is left, so a payment that was still under way is refunded too. Then it tells Catalog that everyone was told.

The order of these steps matters. If the job looked for payments before it released the holds, an order confirmed in between could be missed.

Catalog never calls Orders, because Orders already calls Catalog. Calls in both directions would tie the two together.

**A concert is postponed.** Catalog changes the status, saves an EventChange and asks Inventory to stop its sales. The same job in Orders sends the emails, one per order for each change, also when it crashes halfway. When there is a new date, we keep the earlier one next to it, and sales can open again. The tickets stay valid, and each customer gets an email both times. A new venue works the same way. A refund for someone who can't come on the new date follows later, together with partial refunds.

**A user deletes their account.** We erase the name and the email address, also from the emails we saved, and end every session. The orders stay, because the organiser's sales must still add up. If the user has tickets for an upcoming concert, we save the request now and erase the data automatically when that concert is over. Until then we need the address, in case the concert is cancelled. The last owner of an organiser hands it over first.

## The Options

| Choice | We chose | Instead of | What our choice costs |
| :--- | :--- | :--- | :--- |
| **Guests** | A user without a password: every order works the same | **An order without a user:** fewer rows, but every feature handles two kinds of orders | Unused guests that we must clean up |
| **Organisers** | A company with members: a colleague can take over | **A user who is an organiser:** one table less, but a company can't share an account safely | Every change needs a check of the user's organisation |
| **Rights** | Roles and permissions in tables: a new role is only new rows, and the database guards who can get it | **Roles in a table, their permissions in code:** three tables less, and each change is reviewed, but every new role needs a release | Three more tables, and a lookup on every request |
| **Order contents** | Several ticket types: one payment, and one yes or no for everything | **One ticket type per order:** two tables less, but changing it later means migrating every order | More tables, and the fixed order above |
| **Concerts per order** | One: cancelling a concert refunds exactly its own orders, and the sales of a concert are easy to add up | **Several, like a shopping cart:** one payment for two concerts, but if one is cancelled, we need partial refunds | Someone who wants two concerts orders twice |
| **Venues and artists** | One shared list: an organiser can add to it, and only the platform can change what is there | **A list per organiser:** nobody depends on others, but the same stadium exists many times, and finding all its concerts gets hard | Someone at the platform must fix mistakes and duplicates |
| **Stock** | A counter per ticket type: simple, and one row for 50,000 tickets | **A row per ticket:** buyers rarely wait for each other, but there is far more data | Buyers of one ticket type change the same row one after another |
| **Ticket status** | Each ticket has its own: later we can refund one ticket of an order, or mark it as used at the entrance | **Only the reservation has a status:** one fact in one place, but all its tickets are then always valid or cancelled together | Two statuses that must agree, so we change them in one transaction and test it |
| **Names** | schema.org's: they are defined and documented, and concert pages can describe themselves to search engines and AI apps | **Our own words everywhere:** "ticket type" is clearer than "offer", but we would define every name ourselves, and translate for others | We learn a few names that people don't say, and a table shows which word is which |
| **Discounts** | A code with a limit, for one concert, and at most one per order: easy to explain and to check | **Free ticket types:** nothing extra to build, but anyone can take them, and a code can be given to a few people | One more table, and buyers with the same code change the same row one after another |
| **Links between modules** | Only the ID: a module can change or move its tables alone | **Foreign keys everywhere:** the database refuses every wrong ID, but ties the modules together | A bug can save a wrong ID |

**Why IDs only is safe enough:** we never delete a row that another module points to. A concert becomes "cancelled", and a user loses only their personal data. A reservation item also has a foreign key to its stock, so an order for an unknown ticket type fails. If wrong IDs still turn up, we can add the foreign keys later, after cleaning up the wrong ones.

## What Follows
- **We design all 28 tables now, but build them in small steps.** The RFC of each feature adds the exact columns and indexes.
- **The tech stack decision needs a database with transactions and with unique constraints on only some of the rows.** Not every database has the second.
- **Added later:** numbered seats and API keys for organisers (Phase 3), access for AI apps (Stage 2), partial refunds, refunding many orders in one action, and gift vouchers with a balance.
- **Decided on its own later: how an organiser joins.** For now, a new organiser can start at once, and an admin can suspend it. Real marketplaces first check who a seller is, which is called **KYC** (know your customer). We would simulate that check, like we simulate payments, because we keep no real personal data.
- **Left out on purpose:** scanning tickets at the entrance, giving a ticket to someone else, names on tickets, service fees and tax, paying organisers out, newsletters, and a limit on how many holds one person can have. Each adds tables or columns, and none changes what an existing row means.
- **Decided on its own:** how a retry or a crash never charges twice or issues a ticket twice (idempotency).
- **We look at the counter again** if the "sudden rush" lab shows that buyers wait too long for each other.
