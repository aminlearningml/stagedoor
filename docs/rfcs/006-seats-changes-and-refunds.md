# RFC-006: Numbered Seats, Changes and Refunds

**Status:** Approved

This is the design of steps 15 and 16 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-004](../adr/004-idempotent-purchases.md) and [ADR-010](../adr/010-tests-and-requests.md), and continues where [RFC-005](005-accounts-and-roles.md) stops.

**In short:** customers choose exact seats. An organiser can postpone, move or cancel a concert after the sale starts. A customer can ask for money back for one ticket or more. We build only the backend.

# Part 1: For the Owner

## 1. An Example
Ana sells seats and standing places. Ben buys four tickets: row F, seats 12 to 15. Nobody else can get those seats. One friend is ill, so Ben asks for his money back for seat 15. Ana accepts. The concert is still a month away, so Stagedoor accepts at once too. Ben gets the price of one ticket, and seat 15 is on sale again. Then Ana moves the concert to another day. Ben gets an email. He can't come, so he returns the other three tickets, and gets that money back at once.

## 2. User Stories

| # | As | I can | It works when |
| :--- | :--- | :--- | :--- |
| **R1** | a customer | choose the exact seats | Two people never get the same seat. The second one hears it at once |
| **R2** | an owner | sell seats and standing places for one concert | Each ticket type belongs to one area of the seat map |
| **R3** | a customer | ask for money back for one ticket or more | The owner sees my request. I see the decision, and get an email |
| **R4** | an owner | accept or decline a request | After a yes, Stagedoor accepts at once when the customer asked in time. Then the money goes back, and the place is on sale again |
| **R5** | an owner | postpone or move a concert | Tickets stay valid, and everybody with a ticket gets an email |
| **R6** | a customer | return tickets after a move | The money goes back at once. Nobody has to accept it |
| **R7** | an owner | cancel a concert | The sale stops at once. Everybody gets all their money back, without asking |
| **R8** | an owner | see the orders and the refunds of a concert | I never see a name or an address |
| **R9** | support or an admin of Stagedoor | accept or decline a late request, after the owner's yes | I see the requests that wait for us, the oldest first |
| **R10** | an admin of Stagedoor | do R4, R5, R7 and R8 for every organiser | The audit log has it |

## 3. How Money Goes Back

```mermaid
flowchart TD
    A[Ben asks for money back] --> B{Did the concert move, and is he in time?}
    B -->|yes| D[His tickets end, and the places are on sale again]
    B -->|no| C{Does the owner accept?}
    C -->|yes| P{Did he ask 7 days or more before the start?}
    P -->|yes| D
    P -->|no| Q{Does support or an admin accept?}
    Q -->|yes| D
    Q -->|no| E
    C -->|no| E[Ben keeps his tickets, and reads why]
    F[The owner cancels the concert] --> G[The worker takes one order at a time]
    G --> D
    D --> H[The payment simulator sends the money back]
```

After a cancellation, the places don't go back on sale.

## 4. The Choices

| | We chose | Because | Weak spot |
| :--- | :--- | :--- | :--- |
| **1** | **Only the customer asks,** for one ticket or more. **The owner of the organiser accepts first, and then Stagedoor** | The Owner decided it. Nobody loses a ticket without asking | An owner who never answers keeps the customer waiting. An admin can answer for them |
| **2** | **Stagedoor accepts at once when the customer asked 7 days or more before the start.** Later, support or an admin decides by hand | Most requests need no work from us, and we look at the late ones | 7 days is our guess. It is one number in the code |
| **3** | **After a move, there is a window too:** until 14 days after the change, the money goes back at once. Later, it is a normal request | The change is not the customer's fault | A move of 15 minutes also gives this right |
| **4** | **A concert with numbered seats stays at its venue.** Only its date can move | Row F, seat 12 may not exist somewhere else | For another venue, the owner cancels and starts again |
| **5** | **We save a seat only when someone holds or buys it** | Publishing a concert with 17,000 seats saves nothing extra | To keep a seat out of the sale, we need another table later |
| **6** | **The shared demo owner can't cancel, move or accept.** You need an own account | Otherwise one visitor cancels the concert of another | A request for one of our examples waits for the admin |
| **7** | **We build the seats first, and the refunds after that** | A refund also gives a seat back. Then we write that part once | It changes the order of steps 15 and 16 |

**Needed from outside:** nothing. There is no new website, library, account or key.

# Part 2: For the Coder and the Reviewer

## 5. The Contract

These are additions to `apps/backend/schema.graphql`. `extend` is only for this page.

### Seats

```graphql
enum SeatMapAreaKind {
  standing
  seated
}

"The plan of a venue. It never changes: another plan is another seat map."
type SeatMap @cacheControl(maxAge: 3600, scope: PUBLIC) {
  id: ID!
  name: String!
  area: [SeatMapArea!]!
}

"A block of seats, or a standing area."
type SeatMapArea @cacheControl(maxAge: 3600, scope: PUBLIC) {
  id: ID!
  name: String!
  kind: SeatMapAreaKind!
  capacity: Int!
}

type Seat @cacheControl(maxAge: 3600, scope: PUBLIC) {
  id: ID!
  areaName: String!
  rowName: String!
  seatNumber: Int!
  "The position on the plan of its area, in steps of one seat."
  x: Int!
  y: Int!
  isAccessible: Boolean!
}

extend type Place {
  seatMap: [SeatMap!]!
}

extend type MusicEvent {
  "Null when the concert has no numbered seats."
  seatMap: SeatMap
}

extend type Offer {
  "Null when the concert has no seat map."
  seatMapArea: SeatMapArea
}

extend type OrganizerMusicEvent {
  seatMap: SeatMap
}

extend type OrganizerOffer {
  seatMapArea: SeatMapArea
}

extend type OrderItem {
  "The chosen seats, also before the payment. Empty for a standing place."
  seats: [Seat!]!
}

extend type Ticket {
  seat: Seat
}

extend type Query {
  "All seats of one area, by row and number. Empty for a standing area. Null when there is no such area."
  seats(seatMapAreaId: ID!): [Seat!] @cacheControl(maxAge: 3600, scope: PUBLIC)
  "The seats of this area that nobody can choose now. Null for the same concerts as musicEvent."
  takenSeatIds(musicEventId: ID!, seatMapAreaId: ID!): [ID!]
    @cacheControl(maxAge: 10, scope: PUBLIC)
}

extend input OrderItemInput {
  "For a seated area: as many different seats as orderQuantity. Otherwise leave it out."
  seatIds: [ID!]
}

extend input MusicEventInput {
  "One of the seat maps of the venue. Null: no numbered seats."
  seatMapId: ID
}

extend input OfferInput {
  "Needed with a seat map, and left out without one."
  seatMapAreaId: ID
}
```

- **`MusicEventInput.capacity` becomes `Int`.** Without a seat map it is needed. With one it must be left out, because the areas that have a ticket type decide it.
- **`placeOrder`** can also refuse with `seatTaken`.

### Changes of a concert

```graphql
"rescheduled: another date, and maybe another venue. placeChanged: only another venue."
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
  "The start before this change. Null when it stays the same, and for cancelled."
  previousStartDate: DateTime
  "The venue before this change. Null when it stays the same."
  previousLocation: Place
  "Until when a customer can return tickets. Null for cancelled, and for postponed: then there is no limit yet."
  refundDeadlineDate: DateTime
}

extend type MusicEvent {
  "The newest change after publishing, or null."
  lastChange: MusicEventChange
}

extend type OrganizerMusicEvent {
  lastChange: MusicEventChange
  "Whether the caller can do this now: the role, the account and the status."
  isCancellable: Boolean!
  isPostponable: Boolean!
  isMovable: Boolean!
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

extend type Mutation {
  "Can't be undone. Refuses with sharedAccount, exampleConcert, notPublished, concertStarted or changedMeanwhile. Cancelling twice changes nothing."
  cancelMusicEvent(input: CancelMusicEventInput!): OrganizerMusicEvent!
  "The sale pauses until the concert moves. Refuses like cancelMusicEvent, and with concertCancelled or alreadyMoved. Postponing twice changes nothing."
  postponeMusicEvent(input: PostponeMusicEventInput!): OrganizerMusicEvent!
  "Refuses like cancelMusicEvent, and with concertCancelled or organizerBlocked. Moving to what is already so changes nothing."
  moveMusicEvent(input: MoveMusicEventInput!): OrganizerMusicEvent!
}
```

### Refunds and sales

```graphql
enum RefundReason {
  latePayment
  eventCancelled
  eventMoved
  requested
}

enum RefundRequestReason {
  ill
  cannotAttend
  other
}

"open: the organiser must decide. inReview: the organiser said yes, and Stagedoor must decide."
enum RefundRequestStatus {
  open
  inReview
  approved
  declined
  withdrawn
}

"How a customer gets money back now. atOnce: nobody has to accept it. onRequest: the organiser decides, and then Stagedoor."
enum RefundOption {
  none
  onRequest
  atOnce
}

type RefundRequest @cacheControl(maxAge: 0, scope: PRIVATE) {
  id: ID!
  dateCreated: DateTime!
  reason: RefundRequestReason!
  requestStatus: RefundRequestStatus!
  "The tickets that the customer wants to return."
  tickets: [Ticket!]!
  amountInCents: Int!
  amount: String!
  priceCurrency: String!
  dateDecided: DateTime
  "What the organiser or Stagedoor wrote when they declined."
  declineReason: String
}

extend type Refund {
  reason: RefundReason!
  "The tickets that it is for. Empty when the payment came too late: then there were none."
  tickets: [Ticket!]!
}

extend type Payment {
  refund: Refund @deprecated(reason: "Use refunds: one payment can have several. This is the newest.")
  "The newest first."
  refunds: [Refund!]!
}

extend type Order {
  "The newest change since this order was placed, or null."
  lastChange: MusicEventChange
  refundOption: RefundOption!
  "The newest first."
  refundRequests: [RefundRequest!]!
  "What went back, or is on its way."
  refundedInCents: Int!
  refunded: String!
}

extend type LinkedOrder {
  lastChange: MusicEventChange
  "The newest first."
  refunds: [Refund!]!
  refund: Refund @deprecated(reason: "Use refunds.")
}

"An order as its organiser sees it: no name and no address."
type OrganizerOrder @cacheControl(maxAge: 0, scope: PRIVATE) {
  id: ID!
  dateCreated: DateTime!
  orderStatus: OrderStatus!
  orderedItem: [OrderItem!]!
  ticketCount: Int!
  "Without the cancelled ones."
  validTicketCount: Int!
  totalInCents: Int!
  total: String!
  refundedInCents: Int!
  refunded: String!
  priceCurrency: String!
  refundRequests: [RefundRequest!]!
}

type OrganizerOrderPage @cacheControl(maxAge: 0, scope: PRIVATE) {
  orders: [OrganizerOrder!]!
  nextCursor: String
}

"A request, with what the organiser needs to decide."
type OrganizerRefundRequest @cacheControl(maxAge: 0, scope: PRIVATE) {
  request: RefundRequest!
  order: OrganizerOrder!
  musicEvent: OrganizerMusicEvent!
}

type PlatformRefundRequest @cacheControl(maxAge: 0, scope: PRIVATE) {
  request: RefundRequest!
  order: PlatformOrder!
}

type PlatformRefundRequestPage @cacheControl(maxAge: 0, scope: PRIVATE) {
  refundRequests: [PlatformRefundRequest!]!
  nextCursor: String
}

type OrganizerRefundRequestPage @cacheControl(maxAge: 0, scope: PRIVATE) {
  refundRequests: [OrganizerRefundRequest!]!
  nextCursor: String
}

"How far the refunds of one concert are, for every reason together."
type MusicEventRefunds @cacheControl(maxAge: 0, scope: PRIVATE) {
  "Orders of a cancelled concert that the worker still has to handle."
  waitingOrders: Int!
  "Refunds that are not finished. The worker keeps trying."
  openRefunds: Int!
  completeRefunds: Int!
  "Only the complete ones. A whole number, which can be too large for an Int."
  refundedInCents: Float!
  refunded: String!
  priceCurrency: String!
}

extend type Query {
  "Paid orders and those that were cancelled after payment, the newest first. Needs MusicEvent.viewIncome."
  organizerOrders(musicEventId: ID!, first: Int! = 20, after: String): OrganizerOrderPage!
  "The oldest first. Needs RefundRequest.decide."
  organizerRefundRequests(
    organizerId: ID!
    requestStatus: RefundRequestStatus! = open
    first: Int! = 20
    after: String
  ): OrganizerRefundRequestPage!
  "The requests that are inReview, the oldest first. Needs RefundRequest.review."
  platformRefundRequests(first: Int! = 20, after: String): PlatformRefundRequestPage!
  "Needs MusicEvent.viewIncome. Null for the same concerts as organizerMusicEvent."
  musicEventRefunds(musicEventId: ID!): MusicEventRefunds
}

input RequestRefundInput {
  orderId: ID!
  "Valid tickets of this order, each once."
  ticketIds: [ID!]!
  reason: RefundRequestReason!
}

input WithdrawRefundRequestInput {
  refundRequestId: ID!
}

input AcceptRefundRequestInput {
  refundRequestId: ID!
}

input ReviewRefundRequestInput {
  refundRequestId: ID!
  isApproved: Boolean!
  "Needed for a no, and left out for a yes. 5 to 500 characters. The customer reads it."
  declineReason: String
}

input DeclineRefundRequestInput {
  refundRequestId: ID!
  "5 to 500 characters. The customer reads it."
  reason: String!
}

extend type Mutation {
  "Approved at once when refundOption is atOnce. Replaces a request of this order that is open or inReview. Refuses with orderClosed, concertCancelled, concertStarted or requestLimit."
  requestRefund(input: RequestRefundInput!): Order!
  "Refuses with requestClosed. Withdrawing twice changes nothing."
  withdrawRefundRequest(input: WithdrawRefundRequestInput!): Order!
  "The organiser's yes. The request becomes approved when it was in time, and otherwise inReview. Needs RefundRequest.decide. Refuses with sharedAccount or requestClosed. Twice changes nothing."
  acceptRefundRequest(input: AcceptRefundRequestInput!): OrganizerRefundRequest!
  "The organiser's no. Refuses like acceptRefundRequest."
  declineRefundRequest(input: DeclineRefundRequestInput!): OrganizerRefundRequest!
  "Stagedoor's yes or no to a request that is inReview. Needs RefundRequest.review. Refuses with requestClosed, or waitingForOrganizer when it is still open. The same decision twice changes nothing."
  reviewRefundRequest(input: ReviewRefundRequestInput!): PlatformRefundRequest!
}
```

The web app keeps working: it asks for the old `refund` fields, which stay.

### New errors

| Code | When |
| :--- | :--- |
| `seatTaken` | Someone else holds or has one of the seats |
| `concertCancelled` | Postponing or moving a cancelled concert, or asking for money that comes back by itself |
| `concertStarted` | The concert has started. A postponed concert never counts as started |
| `alreadyMoved` | Postponing a concert that is `rescheduled`. ADR-003 doesn't allow that step |
| `requestClosed` | The request has another end already |
| `waitingForOrganizer` | Stagedoor reviews a request before the organiser said yes |
| `requestLimit` | This order had three requests that were declined or withdrawn |

`sharedAccount` exists. Here it means: a shared account, and the permission comes from a role at the organiser. The local demo admin is shared too, but works through a platform role, so it may do everything of an admin.

**The order of the checks for a change of a concert:** `unauthenticated`, `notFound`, `forbidden`, `sharedAccount`, `exampleConcert`, `notPublished`, already so (give the concert as it is), `concertCancelled`, `concertStarted`, `alreadyMoved`, `organizerBlocked`, `changedMeanwhile`, `invalidInput`.

## 6. Permissions

| Permission | Owner | Staff | Support | Admin |
| :--- | :--- | :--- | :--- | :--- |
| `MusicEvent.cancel`, `MusicEvent.move` (also for postponing) | Own | No | No | Every organiser |
| `RefundRequest.decide` | Own | No | No | Every organiser |
| `RefundRequest.review` | No | No | Every organiser | Every organiser |
| `MusicEvent.viewIncome` (exists, now also for orders and refunds) | Own | No | No | Every organiser |

- **An owner whose organiser is blocked** can still cancel, postpone, and accept requests, because that helps customers. Moving is `organizerBlocked`.
- **Support can now do one thing more than look:** review a late request. Everything else of RFC-005 stays.
- **When an admin accepts for an owner,** that is Stagedoor's yes too, so the request is `approved` at once.
- **Our examples can't be cancelled or moved, also not by an admin.** An admin decides on a request for one, because that doesn't change the concert.
- **A customer** can ask and withdraw with the guest session or the account that has the order (`isOf`). A link from an email can only look.
- **A request of another organiser** is `notFound`, like its concerts.

## 7. Seats

### Seat maps
- **The platform makes them,** in `demo/seat-maps.ts`, from a short description of each area: its name, its kind, its rows and the seats per row. An area has at most 2,000 seats, so one answer stays small.
- **Two maps to start with:** the balcony of Paradiso (small, easy to try) and Ziggo Dome (large). The layouts are made up, and say so in the code. The places of a map are never more than the venue holds.
- **The demo gets one concert with seats at each of these two.** As before, demo data reaches only an empty database. The pull request says how to empty the local one.

### A draft with a seat map
- `seatMapId` must belong to the venue. Every ticket type names one area of that map.
- **Inventory makes one `StockPool` per area that has a ticket type,** with the capacity of the area. Several types can share an area, such as Child and Balcony. Without a map, one pool stays, as today.
- The capacity of a type is at most that of its area. A name is used once per area, and a concert with a map has at most 10 types.
- The places of the concert are the sum of its pools. `countTickets` works that way already.

### Holding seats
`holdTickets` takes the seats of each line. The order of the steps is fixed:

1. Save the Order, as today (ADR-003).
2. Save the Reservation and its items.
3. **Save one `SeatAllocation` per seat, in the order of the seat IDs,** with "on conflict do nothing". When fewer rows come back than we asked for, refuse with `seatTaken`, and undo everything.
4. Lower the counters, as today: each `Stock`, and then each pool.

**Why two people never get one seat:** the database refuses a second active row for the same concert and seat. A second purchase waits until the first one ends, and then gets the seat or `seatTaken`. All seats come in one order, and before any counter, so two purchases can't wait for each other forever.

- **Before that,** Orders checks the seats with Catalog: as many as `orderQuantity`, all different, and all in the area of the ticket type. A wrong one is `invalidInput` with the field, such as `orderedItem.0.seatIds.1`.
- **The hash of the request** includes the sorted seats, only when there are any. So the hashes of old orders stay true.
- **`releaseHold` also ends the allocations,** before it raises the counters.
- **A ticket gets the seat** with the same `reservationItemId` and `position`.

## 8. Changing a Concert

| Change | From | To | Sale |
| :--- | :--- | :--- | :--- |
| **Cancel** | `scheduled`, `postponed`, `rescheduled` | `cancelled` | Stops for good |
| **Postpone** | `scheduled` | `postponed` | Pauses, as RFC-002 says |
| **Move to another date** | `scheduled`, `postponed`, `rescheduled` | `rescheduled` | Continues |
| **Move to another venue,** same date | `scheduled`, `rescheduled` | The same status | Continues |

- **`scheduled` to `rescheduled` in one step** is the order of ADR-003 with both steps in one transaction: one change, one email.
- **A postponed concert always becomes `rescheduled`,** also when the owner chooses the old date again.
- **A change of only the door time or the end** is `invalidInput` with the field `startDate`.
- **A new date is at least 48 hours away,** also for a postponed concert. Otherwise a move to a start a few minutes away would end every right to money back. A change of only the venue keeps the date.
- **For a move we check** the rules of RFC-004, section 7, for the venue and the times. The new venue has the same currency, and room for all places. With a seat map, another venue is `invalidInput` with the field `placeId`.
- **`version` also goes up** with each of these changes.

**The deadline** (`refundDeadlineDate`) is 14 days after a move, or the start when that is earlier. It is `null` while postponed, and for a cancellation. Only the newest change since the order counts.

### In one transaction
1. Lock the concert, as every change of RFC-004 does, and do the checks.
2. Save the new fields, raise `version`, and save a `MusicEventChange` with that version.
3. **Only for a cancellation:** Inventory sets `stockStatus` to `stopped` for every `Stock` of the concert, in the order of their IDs.
4. Save the AuditEntry, and ask for the job `handleMusicEventChange`.

**Why the counters stop:** a purchase doesn't lock the concert, so it can start just before the cancellation. But it changes the row of the counter, and now also asks for `stockStatus = 'open'`. So either the hold is saved first, and the worker finds it, or the counter stops first, and the purchase gets `notForSale`.

### Who must hear it
`Order.musicEventVersion` is the version of the concert that the customer bought. `findSale` reads it together with the prices. `Order.toldMusicEventVersion` is the version that we last told them about. It starts the same.

### The job
`handleMusicEventChange` runs when someone asks for it. `handleMusicEventChanges` runs every minute as the safety net, and takes every change without `dateHandled`. A run stops after 50 seconds, and the next one continues. Each order has its own transaction, which locks the order first and skips one that is locked.

| After | The order is | We do |
| :--- | :--- | :--- |
| **Cancelling** | `paymentDue` | Release the hold. The order becomes `cancelled`. No email: the customer paid nothing |
| | `paymentDue`, with an open payment | The same. If that payment succeeds after all, there is no hold, so it is refunded as a late payment (ADR-004), with the reason `eventCancelled` and the email |
| | `paid` | Return all tickets that are still valid (section 9), and save the email. A request that is `open` or `inReview` becomes `approved` |
| **Postponing, moving** | `paid`, and `toldMusicEventVersion` is lower | Save the email, and raise `toldMusicEventVersion` |

- **When a payment succeeds,** `finishPayment` compares the versions in its own transaction. So a customer who held tickets during the change gets the confirmation and the email about the change.
- **`dateHandled` is set** when no order of the concert that is `paymentDue` or `paid` has a lower `toldMusicEventVersion`. For a cancellation: when none is `paymentDue` or `paid`.
- **The job doesn't look at `expires`,** so a concert that is gone is still handled.

## 9. Money Back

**One function returns tickets,** for a request, a move and a cancellation. In the caller's transaction, after the lock on the Order:

1. Set the tickets to `cancelled`, with `dateCancelled`. When one isn't `valid`, stop with an error.
2. End the allocations of their seats, and then raise the counters.
3. Raise `Payment.refundedInCents` by the prices of the tickets.
4. Save a `Refund` with its reason, and a `RefundItem` per ticket.
5. When no valid ticket is left, the order becomes `cancelled`. Otherwise it stays `paid`.

**`requestRefund`:** lock the order, and then check: `notFound`, `orderClosed`, `concertCancelled`, `concertStarted`, `invalidInput` with a field such as `ticketIds.1`, `requestLimit`. The same tickets as in the waiting or the last approved request give the order as it is, so a double press does nothing more. That check comes before `orderClosed`. With `atOnce`, the request is saved as `approved` without anyone who decided, and the reason of the refund is `eventMoved`. A request that still waited becomes `withdrawn`, which doesn't count for the limit when a new one replaces it.

**`refundOption`** is `none` when the order isn't `paid`, the concert has started or is cancelled. It is `atOnce` when the concert changed since the order and the deadline hasn't passed. Otherwise it is `onRequest`.

**The steps of a request:**

| From | Who | To |
| :--- | :--- | :--- |
| `open` | The owner says yes, and it was **in time** | `approved` |
| `open` | The owner says yes, and it was late | `inReview` |
| `open` | An admin says yes for the owner | `approved` |
| `inReview` | Support or an admin says yes | `approved` |
| `open` | The owner or an admin says no | `declined` |
| `inReview` | Support or an admin says no | `declined` |
| `open`, `inReview` | The customer | `withdrawn` |

- **In time** means: `dateCreated` of the request is 7 days or more before the start that the concert has at the moment of the owner's yes. So a slow owner costs the customer nothing. A postponed concert has no date, so every request is in time.
- **Only `approved` returns tickets.** Until then they stay valid.
- **Each decision** finds the order of the request, locks the order, and reads the request again. The start of the concert is a limit for asking, and not for deciding.

**Refunds get their own job,** `finishRefunds`, every minute, for at most 50 seconds. Today it runs before late holds are released, so 50,000 refunds would block every hold. It takes open refunds first, the oldest first, and tries failed ones again after that. The payment simulator already accepts a part of a payment. It adds up all refunds for each new one, so it now keeps the total per payment.

**When fees come,** `Refund` and `RefundItem` get `feeInCents`, as the [complete design](../research/complete-data-model.md) says. The rows of today stay true.

## 10. The Emails
They use the tables and the way of sending of [RFC-003](003-confirmation-email.md).

| Template | Subject | It says |
| :--- | :--- | :--- |
| `musicEventCancelled` | "Cancelled: The Late Trams" | You get €100.00 back. You don't have to do anything |
| `musicEventPostponed` | "Postponed: The Late Trams" | There is no new date yet. Your tickets stay valid. You can also return them |
| `musicEventMoved` | "New date: The Late Trams", or "New venue: …" | The old and the new date or venue. Your tickets stay valid. Return them before the deadline if you can't come |
| `refundDecided` | "Your refund: The Late Trams" | Which tickets, and how much comes back. Or who declined, the organiser or Stagedoor, and why. While a request is `inReview`, there is no email |

- **The first three are about an order and a change,** so `Notification` gets `causeId`, the ID of the change. The rule that a message exists once includes it. `refundDecided` is about the request.
- **An email is written when it is sent,** with the facts of that moment. The amount of a cancellation comes from its own refund.
- **Every email has a new link to the order.** It works until 7 days after the start, 30 days after a cancellation, and 90 days while postponed.
- **`Order.confirmation` and `resendConfirmation`** stay about the confirmation only.

## 11. Tables

| Module | Table | What is new |
| :--- | :--- | :--- |
| **Catalog** | SeatMap | New: `placeId`, `name` |
| | SeatMapArea | New: `seatMapId`, `name`, `kind`, `capacity`, `position` |
| | Seat | New: `seatMapAreaId`, `rowName`, `seatNumber`, `x`, `y`, `isAccessible` |
| | MusicEvent | `seatMapId` |
| | Offer | `seatMapAreaId` |
| | MusicEventChange | New: `musicEventId`, `version`, `kind`, `previousStartDate`, `newStartDate`, `previousPlaceId`, `newPlaceId`, `refundDeadlineDate`, `dateHandled` |
| **Identity** | Permission, RolePermission | Section 6 |
| | AuditEntry | The subject `RefundRequest` |
| **Inventory** | StockPool | `seatMapAreaId` |
| | Stock | `stockStatus`: `open` or `stopped` |
| | SeatAllocation | New: `musicEventId`, `seatId`, `reservationItemId`, `position`, `dateReleased` |
| | Ticket | `dateCancelled` |
| **Orders** | Order | `musicEventVersion`, `toldMusicEventVersion`, and an index on `musicEventId` |
| | Payment | `refundedInCents` |
| | Refund | `reason`. `paymentId` is no longer unique, and the amount can be lower than the payment |
| | RefundItem | New: `refundId`, `ticketId`, `priceInCents` |
| | RefundRequest | New: `orderId`, `requestedByUserId`, `reason`, `requestStatus`, `acceptedByUserId` and `dateAccepted` (the organiser's yes), `decidedByUserId`, `dateDecided`, `declineReason` |
| | RefundRequestItem | New: `refundRequestId`, `ticketId` |
| **Notifications** | Notification | Four templates, and `causeId` |

**The database refuses:**
- a second `SeatAllocation` without `dateReleased` for the same concert and seat, or for the same place in a hold
- a `refundedInCents` below 0 or above `amountInCents`: this replaces the rule that a refund is always the full payment
- a second `RefundItem` for one ticket
- a second request that is `open` or `inReview` for one order
- `inReview` without `dateAccepted`
- a `dateDecided` for a request that is `open` or `inReview`, or none for one that ended; a `declineReason` for another status than `declined`
- a `cancelled` ticket without `dateCancelled`, or the other way round
- two changes with the same version of one concert
- a `toldMusicEventVersion` below `musicEventVersion`
- the same message twice for one person, subject and cause. Two empty causes count as equal

**Rows that exist:** a refund gets the reason `latePayment`, and its payment gets that `refundedInCents`. An order gets the version that its concert has. A `Stock` is `open`. A `cancelled` ticket, if there is one, gets the time of the migration. The examples that are cancelled, postponed or rescheduled get a `MusicEventChange` that is handled already. Its old date is unknown, so a rescheduled one uses the day before its start.

**AuditEntry:** `MusicEvent.cancelled`, `.postponed` and `.moved`, and `RefundRequest.accepted` (the organiser's yes), `.approved` and `.declined`. A request itself isn't in it: its own row shows who asked and when.

**New prefixes of IDs:** `map_` (SeatMap), `are_` (SeatMapArea), `sea_` (Seat), `req_` (RefundRequest). `OrganizerOrder` uses `ord_`.

## 12. What the Screens Need (built later)

| Screen | From the API |
| :--- | :--- |
| Choose seats on the plan of one area | `musicEvent.seatMap`, `seats`, `takenSeatIds`, `placeOrder`. After `seatTaken`, load the taken seats again |
| Make a concert with seats | `places.seatMap`, `createMusicEvent` |
| The order page: what changed, return tickets, the request and its answer | `lastChange`, `refundOption`, `requestRefund`, `refundRequests` |
| The public page of a concert: "Moved from 10 July 2027" | `lastChange` |
| The dashboard: requests to decide | `organizerRefundRequests`, `acceptRefundRequest`, `declineRefundRequest` |
| Platform: late requests to review | `platformRefundRequests`, `reviewRefundRequest` |
| The dashboard: orders, and how far the refunds are | `organizerOrders`, `musicEventRefunds` |
| Cancel, postpone, move, with the number of tickets sold | `isCancellable`, `isPostponable`, `isMovable`, `sales.sold` |

## 13. How We Test It
We need no new type of test. The coder writes the tests.

| Risk | Test | Level |
| :--- | :--- | :--- |
| **Two people get one seat** | 50 guests want overlapping seats at once, in different orders. Each seat has one owner, nobody waits forever, and the counters are right | API |
| A seat stays taken, or comes back too early | A hold that ends, is let go, or is refunded. A payment that comes too late | API |
| A seat of another area, concert or venue | Each of them, and too few, too many and the same one twice | API |
| **A purchase slips past the cancellation** | 50 guests hold and pay while the owner cancels. At the end no order is `paymentDue` or `paid`, no ticket is valid, and every payment is fully refunded | API |
| **Someone gets too much money back** | 20 requests at once for the same ticket. A request, its approval and a cancellation at the same moment. One ticket back, and then a cancellation: together exactly the payment | API |
| Money goes back twice after a crash | Two workers at once. Stop after each step, and run again | API |
| A failed refund, or many of them, blocks others | One that always fails, and a slow simulator with a late hold | API |
| **A role can do too much** | Every new query and change, for the guest, another guest, owner, staff, an owner of another organiser, support, admin, a shared owner and nobody | API |
| An organiser sees who the customer is | Ask for every field of `OrganizerOrder`: no name, address or user ID | API |
| **A late request skips Stagedoor** | Ask just before and just after the 7 days, with an owner who answers later. A concert that moves in between. An owner tries to review | API |
| A return comes too late or too early | Just before and after the deadline and the start. While postponed. An order from after the move | API |
| A customer doesn't hear about a change, or hears it twice | Hold before the move and pay after it, or at the same moment. Two moves in a row. The job twice at once | API |
| A concert goes to a wrong place or time | Every rule of section 8, just inside and outside its limit | Code and API |
| A wrong step of a status | Every change from every status | Code |
| An email says the wrong thing | Each template, in two time zones, and a decline reason with HTML | Code |
| Old data breaks | The migration, on a database with a late refund and paid orders | API |
| A code or an address ends up in a log | Read the logs of a cancellation with paid orders | API |
| Everything together | The example of section 1, a late request that support accepts, and a cancellation | Requests |

**One measurement, no pass or fail:** cancel a concert with 5,000 paid orders. The pull request says how long the emails and refunds took, and on what.

## 14. How We Build It
**Two pull requests, one after the other, each by a coder who starts fresh.** One long session reads its own history again with every action, so it costs more than two short ones.

| | What | Commits |
| :--- | :--- | :--- |
| **A** | **Numbered seats** (step 16) | 1. Seat maps and drafts with areas. 2. Holding, paying and releasing seats. 3. The demo data, and the Bruno folder "Choose exact seats" |
| **B** | **Changes, refunds and sales** (step 15) | 1. Returning tickets, and refunds in their own job. 2. Requests and decisions. 3. Cancel, postpone and move, with their job. 4. The emails. 5. Orders and refunds for the organiser. 6. The Bruno folder "Change a concert and give money back", with a time skip past the deadline |

**The reviewer looks once, in B,** at the holding of seats from A and at everything about money and permissions in B. Nothing is online yet, so A can be merged before that.

## 15. Not in This Step

| Not now | When, and how it fits |
| :--- | :--- |
| **"Best seats", and a rule against single empty seats** | Later. It chooses, and then uses the same hold |
| **Keeping a seat out of the sale** | Later. A table with the blocked seats of a concert |
| **Organisers who make their own seat map** | Later. `SeatMap` then gets an owner |
| **Changing prices, places or only the door time after publishing** | Later |
| **Sales per day, and a file to download** | Later. `Order` has what it needs |
| **Our fees, and what a payment costs the organiser** | With the fees |
| **An answer when an owner never decides** | Later, such as a reminder after 3 days. Until then the admin decides |
