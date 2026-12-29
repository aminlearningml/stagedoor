# RFC-005: Cancel or Move a Concert

**Status:** Draft

This is the design of step 15 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-004](../adr/004-idempotent-purchases.md) and [ADR-010](../adr/010-tests-and-requests.md), and continues where [RFC-004](004-organiser-dashboard.md) stops.

**In short:** an owner cancels a concert, postpones it, or moves it to another date or venue. Everybody with a ticket gets an email. After a cancellation, everybody gets all their money back. After a move, tickets stay valid, and a customer who can't come returns the order. We build only the backend.

# Part 1: For the Owner

## 1. User Stories

| # | As | I want to | It works when |
| :--- | :--- | :--- | :--- |
| **M1** | an owner | cancel a concert | Nobody can buy a ticket from that moment. All tickets are cancelled, and all payments go back |
| **M2** | an owner | postpone a concert without a new date | The sale pauses. Tickets stay valid |
| **M3** | an owner | move a concert to another date, another venue, or both | The sale continues, and tickets stay valid |
| **M4** | an owner | see how far the refunds are | I see how many orders are refunded, and how many are not yet |
| **M5** | a customer | hear that my concert changed | One email per order says what changed, and has a link to the order. The order page says it too |
| **M6** | a customer | get my money back when I can't come on the new date | One press returns the order. No one has to approve it |

## 2. The Flow

```mermaid
flowchart TD
    A[Owner cancels, postpones or moves] --> B[In one transaction: save the change, and stop the sale if needed]
    B --> C[The worker takes one order at a time]
    C -->|cancelled| D[Cancel the tickets, save a refund and an email]
    C -->|postponed or moved| E[Save an email]
    D --> F[The payment simulator sends the money back]
    E --> G[The customer keeps the tickets, or returns the order]
    G -->|returns| D2[Cancel the tickets, save a refund, put the places back on sale]
    D2 --> F
```

**Why the worker does it:** a concert can have 50,000 orders. The owner gets an answer at once, and a crash in the middle loses nothing. The next run continues with the orders that are left.

## 3. The Choices

| | We chose | Because | Weak spot |
| :--- | :--- | :--- | :--- |
| **1** | **Only the owner** cancels, postpones and moves | All three can cost the organiser money | Staff must wait for the owner |
| **2** | **In a shared demo account, only the session that made the concert** can do this | Otherwise one visitor cancels the concert of another | After signing in again, a visitor can't cancel an earlier concert |
| **3** | **A customer returns an order without approval,** until 14 days after the change, and never after the start | The change is not the customer's fault. A fixed rule needs nobody to decide | A move of 15 minutes also gives this right |
| **4** | **Only a whole order** goes back | [The data model](../adr/003-data-model.md) starts with full refunds. The amount is then always the payment | One friend of a group can't return one ticket |
| **5** | **A concert that moved can't be postponed again.** The owner moves it once more, or cancels it | ADR-003 allows only this order of statuses | An owner who doesn't know the second new date must wait or cancel |
| **6** | **A new venue needs the same currency, and room for all places** | Prices and tickets that exist stay true | An owner can't move to a smaller venue, also when few tickets are sold |

**Needed from outside:** nothing. There is no new website, library, account or key.

# Part 2: For the Coder, the Tester and the Reviewer

## 4. The Contract

These are additions to `apps/backend/schema.graphql`. `extend` is only for this page.

```graphql
"What changed. rescheduled: another date, and maybe another venue. placeChanged: only another venue."
enum MusicEventChangeKind {
  cancelled
  postponed
  rescheduled
  placeChanged
}

"A change that customers must hear about."
type MusicEventChange @cacheControl(maxAge: 10, scope: PUBLIC) {
  kind: MusicEventChangeKind!
  dateCreated: DateTime!
  "The start before this change. Null when the start stays the same, and for cancelled."
  previousStartDate: DateTime
  "The venue before this change. Null when the venue stays the same."
  previousLocation: Place
  "Until when a customer can return an order. Null for cancelled, and while the concert is postponed: then there is no limit yet."
  refundDeadlineDate: DateTime
}

enum RefundReason {
  latePayment
  eventCancelled
  eventMoved
}

extend type MusicEvent {
  "The newest change after publishing, or null."
  lastChange: MusicEventChange
}

extend type Order {
  "The newest change since this order was placed, or null."
  lastChange: MusicEventChange
  "Whether returnOrder works now."
  isReturnable: Boolean!
}

extend type LinkedOrder {
  lastChange: MusicEventChange
}

extend type Refund {
  reason: RefundReason!
}

extend type OrganizerMusicEvent {
  lastChange: MusicEventChange
  "Whether the caller can do this now: the role, the status, and in a shared account also the session."
  isCancellable: Boolean!
  isPostponable: Boolean!
  isMovable: Boolean!
}

"How far the refunds of one concert are, for every reason together."
type MusicEventRefunds @cacheControl(maxAge: 0, scope: PRIVATE) {
  "Orders of a cancelled concert that the worker still has to handle. 0 for other concerts."
  waitingOrders: Int!
  "Refunds that are not finished. The worker keeps trying."
  openRefunds: Int!
  completeRefunds: Int!
  "What went back. A whole number, which can be too large for an Int."
  refundedInCents: Float!
  refunded: String!
  priceCurrency: String!
}

extend type Query {
  "Null for the same concerts as organizerMusicEvent. Refuses with forbidden without the permission MusicEvent.viewIncome."
  musicEventRefunds(musicEventId: ID!): MusicEventRefunds
}

input CancelMusicEventInput {
  musicEventId: ID!
  version: Int!
}

input PostponeMusicEventInput {
  musicEventId: ID!
  version: Int!
}

"Everything about the new date and venue, so also send what stays the same."
input MoveMusicEventInput {
  musicEventId: ID!
  version: Int!
  placeId: ID!
  doorTime: DateTime
  startDate: DateTime!
  endDate: DateTime
}

input ReturnOrderInput {
  orderId: ID!
}

extend type Mutation {
  "Can't be undone. Refuses with notPublished, concertStarted, notYourConcert, changedMeanwhile or exampleConcert. Cancelling twice changes nothing."
  cancelMusicEvent(input: CancelMusicEventInput!): OrganizerMusicEvent!
  "The sale pauses until the concert moves. Refuses like cancelMusicEvent, and with concertCancelled or alreadyMoved. Postponing twice changes nothing."
  postponeMusicEvent(input: PostponeMusicEventInput!): OrganizerMusicEvent!
  "Refuses like cancelMusicEvent, and with concertCancelled. Moving to what is already so changes nothing."
  moveMusicEvent(input: MoveMusicEventInput!): OrganizerMusicEvent!
  "Gives back all tickets and all money. Refuses with orderClosed or notReturnable. Returning twice changes nothing."
  returnOrder(input: ReturnOrderInput!): Order!
}
```

**Texts in the contract that change:**
- `version` of `OrganizerMusicEvent` also goes up when a published concert is cancelled, postponed or moved. Pausing still doesn't raise it.
- `Payment.refund` is no longer only for a late payment. `sold` in `TicketSales` counts valid tickets, so it goes down after a refund.

### Errors

| New code | When |
| :--- | :--- |
| `concertCancelled` | Postponing or moving a cancelled concert |
| `concertStarted` | The concert has started. A postponed concert never counts as started |
| `alreadyMoved` | Postponing a concert that is `rescheduled` |
| `notYourConcert` | A shared account, and another session made this concert |
| `notReturnable` | The concert didn't change since the order, or the deadline has passed |

`notPublished` exists already. Its sentence for these changes is "Change or delete the draft instead".

**The order of the checks** follows RFC-004: `unauthenticated`, `notFound`, `forbidden`, `exampleConcert`. Then: `notYourConcert`, `notPublished`, already so (give the concert as it is), `concertCancelled`, `concertStarted`, `alreadyMoved`, `changedMeanwhile`, `invalidInput`.

**For `returnOrder`:** a guest session as for every order. Someone else's order is `notFound`. An order that was returned already, with a refund for `eventMoved`, comes back as it is. Any other order that isn't `paid` is `orderClosed`. Then `notReturnable`.

## 5. What Changes, and When

| Change | From | To | Sale |
| :--- | :--- | :--- | :--- |
| **Cancel** | `scheduled`, `postponed`, `rescheduled` | `cancelled` | Stops for good |
| **Postpone** | `scheduled` | `postponed` | Pauses, as RFC-002 says |
| **Move to another date** | `scheduled`, `postponed`, `rescheduled` | `rescheduled` | Continues |
| **Move to another venue,** same date | `scheduled` or `rescheduled` | The same status | Continues |

- **`scheduled` to `rescheduled` in one step** is ADR-003's order, with both steps in one transaction. It is one change with one email.
- **A postponed concert always becomes `rescheduled`,** also when the owner chooses the old date again.
- **A change of only the door time or the end** is `invalidInput` with the field `startDate`. Step 16 designs it.

### What we check for a move
The rules of RFC-004, section 7, for `placeId`, `startDate`, `doorTime` and `endDate`. Also:

| Field | Rule |
| :--- | :--- |
| **placeId** | The venue has the same currency as the ticket types, and holds at least all places of the concert |

Ticket types keep their `validFrom` and `validThrough`. Every sale already ends at the start of the concert at the latest.

### The deadline

| Kind | `refundDeadlineDate` |
| :--- | :--- |
| **rescheduled, placeChanged** | 14 days after the change, or the start when that is earlier |
| **postponed** | `null`. The customer can return the order until the concert moves. Then the deadline of the move counts |
| **cancelled** | `null`. The refund is automatic |

Each change sets its own deadline. Only the newest change since the order counts.

## 6. How It Works

### The owner's change
In one transaction:

1. Lock the row of the concert, as every change of RFC-004 does, and do the checks.
2. Save the new fields, raise `version`, and save a `MusicEventChange` with that version.
3. **Only for a cancellation:** Catalog asks Inventory to stop the counters. It sets `stockStatus` to `stopped` for every `Stock` of the concert, in the order of their IDs.
4. Save the AuditEntry, and ask for the job `handleMusicEventChange` with the ID of the change.

**Why the counters stop:** a purchase doesn't lock the concert, so it can start just before the cancellation. But it does change the row of the counter. `holdTickets` now also asks for `stockStatus = 'open'`. So either the hold is saved first, and the worker finds it, or the counter stops first, and the purchase gets `notForSale`. There is no moment in between. The rows are locked in the same order as in a purchase, so nobody waits forever.

### Which customers must hear it
Two new fields on an order say which version of the concert the customer knows:

| Field | Meaning |
| :--- | :--- |
| `musicEventVersion` | The version when the order was placed. It never changes |
| `toldMusicEventVersion` | The version that we last told the customer about. It starts the same |

`findSale` gives the version together with the prices, in one query. So an order never has a newer version than the facts that the customer bought.

### The job
`handleMusicEventChange` runs at once when a sender asks for it. The job of every minute, `handleMusicEventChanges`, is the safety net and takes every change without `dateHandled`. A run stops after 50 seconds, and the next one continues. It takes the orders in groups of 20, with one transaction per order that locks the order first. It skips an order that someone else has locked.

**After a cancellation,** for every order that is `paymentDue` or `paid`:

| The order is | In one transaction |
| :--- | :--- |
| `paymentDue` | Release the hold. The order becomes `cancelled`. No email: the customer paid nothing. The order page says why |
| `paymentDue` with an open payment | The same. If the payment succeeds after all, there is no hold any more, so the way of RFC-002 for a late payment refunds it. The reason is then `eventCancelled`, and the customer gets the email |
| `paid` | Cancel the tickets, give the places back to the counters, save a Refund, save the email. The order becomes `cancelled` |

**After postponing or moving,** for every `paid` order whose `toldMusicEventVersion` is lower than the version of the change: save the email, and raise `toldMusicEventVersion` to the version of the concert now.

**When a payment succeeds,** `finishPayment` does the same check in its own transaction. So a customer who held tickets during the change gets the confirmation and the email about the change.

**When is a change handled?** `dateHandled` is set when no order of the concert that is `paymentDue` or `paid` has a lower `toldMusicEventVersion`. For a cancellation: when no order is `paymentDue` or `paid`. So a change waits until the last old hold is paid or has ended. Otherwise a payment that finishes at the same moment could be missed.

**A concert that is gone** (RFC-004: after 24 hours) is still handled. The job doesn't look at `expires`.

### Refunds get their own job
Today, `finishOrders` sends refunds and then releases late holds. With 50,000 refunds, holds would wait for a long time. So refunds move to a job `finishRefunds`, every minute, which stops after 50 seconds too. It takes the oldest first, and it tries a failed refund again only after all open ones, so failures can't block the others.

A refund is still always the full payment, and the database still allows one per payment. When fees come, the full payment includes our fee.

### Returning an order
In one transaction: lock the order, do the checks by the clock of the database, cancel the tickets, give the places back, save the Refund with `eventMoved`, and set the order to `cancelled`. The places are for sale again at once. While the concert is postponed, its sale stays paused.

Two presses at once give one refund: the second waits for the lock, and finds an order that was returned.

## 7. The Emails

They use the tables and the way of sending of [RFC-003](003-confirmation-email.md). Each order gets its own email, because its link opens that order.

| Template | Subject | It says |
| :--- | :--- | :--- |
| `musicEventCancelled` | "Cancelled: The Late Trams" | The concert is cancelled. You get €100.00 back. You don't have to do anything |
| `musicEventPostponed` | "Postponed: The Late Trams" | There is no new date yet. Your tickets stay valid. If you don't want to wait, return your order |
| `musicEventMoved` | "New date: The Late Trams", or "New venue: …" | The old and the new date or venue. Your tickets stay valid. If you can't come, return your order before the deadline |

Every email also has the link, its warning, and the sentence that this is a demo. Returning works only in the browser that placed the order, so the email says that too: a link only shows an order (RFC-003).

- **One email per order and change.** `Notification` gets `musicEventChangeId`, and the rule that a message exists once includes it.
- **The email is written when it is sent,** with the facts of that moment. If a concert moves twice in a short time, a customer can get two emails with the same newest facts. That is better than an old date.
- **Notifications hands the template and the change to the function that writes the email.** Orders writes all of them, as today.
- **How long the link works:** until 7 days after the new start. After a cancellation, 30 days. While postponed, 90 days. Older links keep their own end.
- **`Order.confirmation` and `resendConfirmation` stay about the confirmation only.** When an email about a change bounces, the order page still shows the change.

## 8. Tables

| Module | Table | What is new |
| :--- | :--- | :--- |
| **Catalog** | MusicEventChange | New: `musicEventId`, `version`, `kind`, `previousStartDate`, `newStartDate`, `previousPlaceId`, `newPlaceId`, `refundDeadlineDate`, `dateHandled` |
| | MusicEvent | `createdBySessionId`, `null` for an example and for concerts from before this step |
| **Identity** | User | `isShared`: true for the demo accounts |
| | RolePermission | `MusicEvent.cancel` and `MusicEvent.move` for the owner |
| **Inventory** | Stock | `stockStatus`: `open` or `stopped` |
| | Ticket | `dateCancelled` |
| **Orders** | Order | `musicEventVersion`, `toldMusicEventVersion`; an index on `musicEventId` for orders that are `paymentDue` or `paid` |
| | Refund | `reason`: `latePayment`, `eventCancelled` or `eventMoved` |
| **Notifications** | Notification | Three templates, and `musicEventChangeId` |

**The database refuses:**
- two changes with the same version of one concert
- a `cancelled` ticket without `dateCancelled`, or the other way round
- a `toldMusicEventVersion` below `musicEventVersion`
- the same message twice for one person, order and change. The rule treats two empty changes as equal
- a change with a new start but no old one, except after `postponed`, and a new venue without the old one

**Rows that exist:** an order gets the version its concert has at the migration. A refund gets `latePayment`. A Stock is `open`. The examples that are cancelled, postponed or rescheduled get a `MusicEventChange` that is handled already, so `lastChange` isn't empty.

**AuditEntry:** `MusicEvent.cancelled`, `.postponed` and `.moved`. The return of an order isn't in it: that is the customer's own act, and the Refund shows it.

## 9. What the Screens Need (built later)

| Screen | What the user sees | From the API |
| :--- | :--- | :--- |
| **A concert in the dashboard** | "Cancel", "Postpone" and "Move" when they work now | `isCancellable`, `isPostponable`, `isMovable` |
| **Before cancelling** | "This can't be undone. 1,204 tickets are sold. Everybody gets their money back." | `sales.sold`, `sales.incomeInCents` |
| **Moving** | The date and venue part of the form of RFC-004 | `places`, `moveMusicEvent` |
| **After cancelling** | "1,100 orders are refunded, 104 are waiting" | `musicEventRefunds` |
| **The public page of a concert** | "Moved from 10 July 2027", or "The venue was Paradiso" | `lastChange` |
| **The order page** | What changed, "Return this order" and until when | `lastChange`, `isReturnable`, `returnOrder` |
| **A cancelled order** | "This concert is cancelled. You get the full amount back", with the status of the refund | `lastChange`, `payment.refund` |
| **An order through the link** | The same, without a button | `LinkedOrder.lastChange`, `refund` |

| Error | The screen says |
| :--- | :--- |
| `notYourConcert` | "Another visitor made this concert. Make your own to try this." |
| `concertStarted` | "This concert has started." |
| `concertCancelled` | "This concert is cancelled." |
| `alreadyMoved` | "This concert has moved before. Choose a new date, or cancel it." |
| `notReturnable` | "You can't return this order any more." |

## 10. How We Test It
We need no new type of test.

| Risk | Test | Level |
| :--- | :--- | :--- |
| **A purchase slips past the cancellation** | 50 guests hold and pay while the owner cancels, many times. At the end, no order is `paymentDue` or `paid`, no ticket is valid, every complete payment has one refund, and every counter is full again | API |
| Someone gets their money back twice, or too little | Two workers at once. Stop after each step and run again. The refund is the payment | API |
| A refund that fails blocks others | One payment whose refund always fails, between others | API |
| Many refunds keep late holds waiting | Open refunds, a simulator that answers slowly, and a late hold: it ends within the next run | API |
| A customer doesn't hear about a move | Hold before the move and pay after it. Pay at the same moment as the move. Two moves in a row | API |
| A customer hears it twice | Run the job twice at once, and again after a crash | API |
| A payment is open when the concert is cancelled | It succeeds, is declined, or loses its answer | API |
| A return comes too late or too early | Just before and after the deadline and the start. While postponed. An order from after the move | API |
| Two presses return twice | 20 at once: one refund, and the places are back once | API |
| A role can do too much | Every new change and `musicEventRefunds`, for owner, staff, an owner of another organiser, a guest and nobody | API |
| A visitor cancels someone else's concert | Two sessions of the same demo account | API |
| Two colleagues at once | Cancel and move with the same version: one succeeds | API |
| A concert goes to a wrong place or time | Every rule of section 5, just inside and outside its limit. A venue with another currency, and one that is too small | Code and API |
| The status takes a wrong step | Every change from every status | Code |
| An email says the wrong thing | Each template, a move of the date, the venue and both, in two time zones, and a name with HTML | Code |
| A link stops too early | After a move to a later date | API |
| A token, a code or an address ends up in a log | Read the logs of a cancellation with paid orders | API |
| Everything together | Buy, move, read the email, return. Buy again, cancel, see the refund | Requests |

**One measurement, no pass or fail:** cancel a concert with 5,000 paid orders. The pull request says how long the emails and the refunds took, and on what.

## 11. How We Build It
**One pull request,** which ticks step 15, with a commit per part:

1. The tables, and the owner's three changes with the stop of the counters
2. The job, and refunds in their own job
3. The three emails
4. Returning an order, and `musicEventRefunds`
5. The Bruno folder "Cancel or move a concert": the normal flow, and each error that a request can show. The time skipper gets one more change, which ends the deadline of an order's concert

It touches money, so the coder, the tester and the reviewer run on Opus, as the build step says.

## 12. Not in This Step

| Not now | When, and how it fits |
| :--- | :--- |
| **A refund that the owner gives,** such as for illness | Step 16. `Refund.reason` gets `requested` |
| **Changing the door time, prices or places** | Step 16 |
| **An admin who cancels for an organiser** | Step 18. The same changes, with another permission |
| **Returning some tickets of an order** | Later. `RefundItem` in the [complete design](../research/complete-data-model.md) is for this |
| **Telling the customer that the refund arrived** | Later. The order page shows it |
| **What the payments cost the organiser** | With the fees |
