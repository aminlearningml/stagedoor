# RFC-007: Fees, Discount Codes, Payouts and Links

**Status:** Approved

This is the design of steps 17 and 18 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-004](../adr/004-idempotent-purchases.md) and [ADR-005](../adr/005-later-modules-and-waiting-room.md), and continues where [RFC-006](006-seats-changes-and-refunds.md) stops.

**In short:** Stagedoor earns a fee and pays organisers. An admin changes the language, the currency and the fee of the site without a new release, and starts promotions for all concerts. An owner makes discount codes, and shares tickets and the staff role with a link. All money is simulated. We build only the backend.

# Part 1: For the Owner

## 1. An Example
Stagedoor asks 4% and €0.99 per ticket. For her concert, Ana asks €40, so customers see €42.59. Then an admin starts a promotion for a week: €1.00 off our fee, for every ticket of every concert. Customers now see €41.59.

| What happens | Money |
| :--- | :--- |
| Ben buys two tickets with Ana's code SPRING10 (10% off) | He pays 2 × (€36.00 + €1.43) = **€74.86** |
| Ben is ill and returns one. Ana accepts | He gets **€36.00**. The fee stays |
| Ana sends Mila a link for one ticket to pay | Mila pays **€41.59** |
| Ana sends Joris a link for one ticket as a gift | Joris pays **nothing** |
| The concert takes place. 7 days later, Ana is paid | €36.00 + €40.00 = **€76.00** |
| Stagedoor keeps the fees | 2 × €1.43 + €1.59 = **€4.45** |

Later, Ana sends Joris another link, and he becomes staff.

## 2. User Stories

| # | As | I can | It works when |
| :--- | :--- | :--- | :--- |
| **F1** | an admin | change the language, the currency and the fee of the site, with a reason | New concerts use them. Concerts on sale keep their currency and fee |
| **F2** | an admin | start and end a promotion for all concerts in a period: an amount or a percentage off our fee | Every ticket that someone starts to buy in that period is cheaper, also for concerts already on sale |
| **F3** | a customer | see the full price from the start | The price in the list is the price I pay |
| **F4** | an owner | make, pause and resume a discount code | It works only for my concert, in its period, and not more often than I said |
| **F5** | a customer | use a code | I see the new price before I hold tickets |
| **F6** | an owner | see my balance, and get paid after the concert | Each amount says where it comes from |
| **F7** | an owner | share remaining tickets with a link, to pay or as a gift | Those tickets are held for that person until the link ends |
| **F8** | the person with the link | take the tickets, also as a guest | It works once |
| **F9** | an owner | invite staff with a link, and remove them | A removed person can do nothing from that moment |
| **F10** | an admin | see what Stagedoor earned | The fees that stay, per currency |

## 3. Where the Money Goes

```mermaid
flowchart LR
    B[The customer pays the price and the fee] --> S[Stagedoor keeps the fee]
    B --> A[The price goes to the balance of the organiser]
    A -->|ill: only the price goes back| R[The customer]
    A -->|cancelled or moved: the price goes back| R
    S -->|cancelled or moved: the fee goes back too| R
    A -->|7 days after the concert| P[The organiser is paid]
```

## 4. The Choices

| | We chose | Because | Weak spot |
| :--- | :--- | :--- | :--- |
| **1** | **The site has one language, one currency and one fee.** A concert on sale keeps the currency and the fee it was published with | Nobody gets a higher price after the sale starts | A concert in London is sold in euros too. We never convert prices |
| **2** | **A promotion lowers our fee,** by an amount or a percentage, for every concert at once. 100% means no fee | The organiser always gets the same, and we can never lose more than our fee | On a ticket of €40, a customer saves €2.59 at most |
| **3** | **The customer always pays the fee, and always sees it in the price** | One rule. An organiser who wants a round price lowers their own price | An organiser can't show "no fee" |
| **4** | **The money waits until 7 days after the concert,** and longer while a request for a refund is open | We rarely have to ask money back from an organiser | Organisers wait. A cancelled concert can still leave a small debt for payment costs |
| **5** | **A shared ticket is held at once,** and until the link ends | "This is for you" must be true | An owner can keep tickets off the sale. They come back after 7 days at most |
| **6** | **A gift has no fee, and a concert has at most 50 gift tickets** | A gift brings no money. The limit stops selling outside Stagedoor | A large guest list needs an admin who raises the limit |
| **7** | **Staff join with a link that the owner sends** | Our demo inbox can't deliver to another person's browser | Whoever opens the link first gets the role. The owner sees the name and can remove them |

**Needed from outside:** nothing. There is no new website, library, account or key.

# Part 2: For the Coder and the Reviewer

## 5. The Contract

These are additions to `apps/backend/schema.graphql`. `extend` is only for this page. Every new type is `@cacheControl(maxAge: 0, scope: PRIVATE)`, unless it says something else.

### Settings and promotions

```graphql
"What every visitor may know about the site."
type SiteSettings @cacheControl(maxAge: 10, scope: PUBLIC) {
  "Such as en."
  language: String!
  "Of new concerts, such as EUR."
  priceCurrency: String!
}

"What an admin can change without a release. The newest version counts."
type PlatformSettings {
  version: Int!
  dateCreated: DateTime!
  language: String!
  priceCurrency: String!
  "Hundredths of a percent: 400 is 4%."
  feeBasisPoints: Int!
  "Per ticket, in cents of priceCurrency."
  feeInCents: Int!
}

enum DiscountKind {
  percentage
  amount
}

"Lowers our fee for every ticket of every concert, during a period."
type FeePromotion {
  id: ID!
  name: String!
  kind: DiscountKind!
  "A percentage of the fee from 1 to 100, or cents per ticket."
  value: Int!
  "Only for an amount: it counts for concerts in this currency."
  priceCurrency: String
  validFrom: DateTime!
  validThrough: DateTime!
  "When an admin ended it early."
  dateEnded: DateTime
}

"The fee of a concert: agreed when it was published, or for a draft what it would be now."
type TicketFee {
  feeBasisPoints: Int!
  feeInCents: Int!
  "The name of the promotion that lowers it now, or null."
  promotionName: String
}

type PlatformIncome {
  priceCurrency: String!
  "Fees of paid tickets, without the fees that went back."
  feesInCents: Float!
  fees: String!
}

extend type Query {
  siteSettings: SiteSettings!
  "Needs PlatformSettings.view."
  platformSettings: PlatformSettings!
  "Needs PlatformSettings.view. The newest first, at most 100."
  feePromotions: [FeePromotion!]!
  "Needs PlatformIncome.view."
  platformIncome: [PlatformIncome!]!
}

input ChangePlatformSettingsInput {
  "The version that you saw."
  version: Int!
  reason: String!
  language: String!
  priceCurrency: String!
  feeBasisPoints: Int!
  feeInCents: Int!
}

input StartFeePromotionInput {
  name: String!
  kind: DiscountKind!
  value: Int!
  validFrom: DateTime!
  validThrough: DateTime!
}

input EndFeePromotionInput {
  feePromotionId: ID!
}

extend type Mutation {
  "Needs PlatformSettings.edit. Refuses with changedMeanwhile."
  changePlatformSettings(input: ChangePlatformSettingsInput!): PlatformSettings!
  "Needs PlatformSettings.edit."
  startFeePromotion(input: StartFeePromotionInput!): FeePromotion!
  "Needs PlatformSettings.edit. Ending twice changes nothing."
  endFeePromotion(input: EndFeePromotionInput!): FeePromotion!
}
```

### Prices and codes

```graphql
extend type Offer {
  "The part of the price that is our fee."
  feeInCents: Int!
}

extend type OrganizerOffer {
  "What a customer pays: the price and the fee."
  customerPriceInCents: Int!
  customerPrice: String!
}

extend type OrganizerMusicEvent {
  fee: TicketFee!
  "Needs MusicEvent.viewIncome, and is null without it."
  discountCodes: [DiscountCode!]
}

extend type OrderItem {
  "Per ticket, without discount and fee."
  originalPriceInCents: Int!
  discountInCents: Int!
  feeInCents: Int!
}

extend type Order {
  "The code that was used, or null."
  discountCode: String
}

enum DiscountStatus {
  active
  paused
}

type DiscountCode {
  id: ID!
  code: String!
  kind: DiscountKind!
  "A percentage from 1 to 90, or cents per ticket."
  value: Int!
  validFrom: DateTime!
  validThrough: DateTime
  "One use is one order."
  maximumUses: Int!
  uses: Int!
  discountStatus: DiscountStatus!
}

"What one ticket costs with a code."
type DiscountedOffer {
  offerId: ID!
  discountInCents: Int!
  priceInCents: Int!
  price: String!
}

extend type Query {
  "Null when this code doesn't work now, whatever the reason."
  discountedOffers(musicEventId: ID!, code: String!): [DiscountedOffer!]
}

extend input PlaceOrderInput {
  "Capitals or not. Refuses with codeNotValid."
  discountCode: String
}

input CreateDiscountCodeInput {
  musicEventId: ID!
  "4 to 20 letters and digits."
  code: String!
  kind: DiscountKind!
  value: Int!
  validFrom: DateTime!
  validThrough: DateTime
  maximumUses: Int!
}

input PauseDiscountCodeInput {
  discountCodeId: ID!
}

input ResumeDiscountCodeInput {
  discountCodeId: ID!
}

extend type Mutation {
  "Needs DiscountCode.edit. Refuses with codeTaken or codeLimit."
  createDiscountCode(input: CreateDiscountCodeInput!): DiscountCode!
  "Needs DiscountCode.edit. Pausing twice changes nothing."
  pauseDiscountCode(input: PauseDiscountCodeInput!): DiscountCode!
  "Needs DiscountCode.edit."
  resumeDiscountCode(input: ResumeDiscountCodeInput!): DiscountCode!
}
```

**What changes in the contract that exists:**
- **`Offer.priceInCents`, `MusicEvent.lowPriceInCents` and `OrderItem.priceInCents` are what the customer pays,** with the fee. So quantity times price is still the total, and the web app needs no change.
- **`OrganizerOffer.priceInCents`** stays the price that the owner chose.
- **`OrganizerOrder.totalInCents` and `refundedInCents`** are what the customer paid and got back. The parts are in `orderedItem`.
- **`TicketSales.incomeInCents`** is now the sum over valid tickets of the price minus the discount.
- **`RefundRequest.amountInCents`** is what goes back: without the fee for a normal request.

### Balance and payouts

```graphql
enum BalanceEntryKind {
  sale
  refund
  paymentCost
}

type BalanceEntry {
  id: ID!
  dateCreated: DateTime!
  kind: BalanceEntryKind!
  musicEvent: OrganizerMusicEvent!
  "Below zero for a refund and a cost."
  amountInCents: Int!
  amount: String!
  priceCurrency: String!
  "Null while it isn't paid out."
  payoutId: ID
}

type BalanceEntryPage {
  entries: [BalanceEntry!]!
  nextCursor: String
}

type Balance {
  priceCurrency: String!
  "Everything that isn't paid out. It can be below zero."
  totalInCents: Float!
  total: String!
  "The part that the next payout takes."
  readyInCents: Float!
  ready: String!
}

enum PayoutStatus {
  open
  complete
  failed
}

type Payout {
  id: ID!
  dateCreated: DateTime!
  payoutStatus: PayoutStatus!
  amountInCents: Float!
  amount: String!
  priceCurrency: String!
  dateCompleted: DateTime
}

type PayoutAccount {
  holderName: String!
  "Only the last four digits."
  maskedNumber: String!
  "No payout before this moment, because the account is new."
  usableFrom: DateTime!
}

type OrganizerFinance {
  balances: [Balance!]!
  payoutAccount: PayoutAccount
  "The newest 100."
  payouts: [Payout!]!
}

extend type Query {
  "Needs Payout.view. Null for the same organisers as organizerMusicEvents."
  organizerFinance(organizerId: ID!): OrganizerFinance
  "Needs Payout.view. The newest first."
  balanceEntries(organizerId: ID!, first: Int! = 20, after: String): BalanceEntryPage
}

input SetPayoutAccountInput {
  organizerId: ID!
  holderName: String!
  "Made up: TEST and 8 digits. Anything else is refused, so no real number gets in."
  accountNumber: String!
}

extend type Mutation {
  "Needs PayoutAccount.edit. Refuses with sharedAccount."
  setPayoutAccount(input: SetPayoutAccountInput!): PayoutAccount!
}
```

### Links for tickets and staff

```graphql
enum TicketInvitationKind {
  paid
  gift
}

enum InvitationStatus {
  open
  accepted
  withdrawn
  expired
}

"Tickets that an owner keeps for one person."
type TicketInvitation {
  id: ID!
  "A note of the owner, such as \"Joris\". Only the owner sees it."
  label: String!
  kind: TicketInvitationKind!
  invitationStatus: InvitationStatus!
  offer: OrganizerOffer!
  ticketCount: Int!
  seats: [Seat!]!
  expires: DateTime!
}

"The code is shown once. We keep only its hash."
type NewTicketInvitation {
  invitation: TicketInvitation!
  code: String!
}

"What the person with the link sees."
type LinkedTicketInvitation {
  musicEvent: MusicEvent!
  offerName: String!
  kind: TicketInvitationKind!
  ticketCount: Int!
  seats: [Seat!]!
  "Zero for a gift."
  totalInCents: Int!
  total: String!
  priceCurrency: String!
  expires: DateTime!
}

"Someone who works for an organiser, without their address."
type OrganizerMember {
  id: ID!
  name: String!
  roleName: String!
  dateJoined: DateTime!
}

type StaffInvitation {
  id: ID!
  label: String!
  invitationStatus: InvitationStatus!
  expires: DateTime!
}

type NewStaffInvitation {
  invitation: StaffInvitation!
  code: String!
}

type LinkedStaffInvitation {
  organizerName: String!
  roleName: String!
  expires: DateTime!
}

type OrganizerTeam {
  members: [OrganizerMember!]!
  "The newest 100."
  invitations: [StaffInvitation!]!
}

extend type Query {
  "Needs TicketInvitation.edit. The newest 100. Null for the same concerts as organizerMusicEvent."
  ticketInvitations(musicEventId: ID!): [TicketInvitation!]
  "Without a session. Null when the link doesn't work any more."
  linkedTicketInvitation(code: String!): LinkedTicketInvitation
  "Needs OrganizationRole.edit. Null when the caller has nothing to do with it."
  organizerTeam(organizerId: ID!): OrganizerTeam
  "Without a session. Null when the link doesn't work any more."
  linkedStaffInvitation(code: String!): LinkedStaffInvitation
}

input CreateTicketInvitationInput {
  offerId: ID!
  kind: TicketInvitationKind!
  label: String!
  "1 to 10."
  ticketCount: Int!
  "For a seated area: as many as ticketCount."
  seatIds: [ID!]
}

input WithdrawTicketInvitationInput {
  ticketInvitationId: ID!
}

input AcceptTicketInvitationInput {
  code: String!
  "For a gift to a guest. Left out for an account, and for tickets to pay."
  email: String
}

input CreateStaffInvitationInput {
  organizerId: ID!
  label: String!
}

input WithdrawStaffInvitationInput {
  staffInvitationId: ID!
}

input AcceptStaffInvitationInput {
  code: String!
}

input RemoveStaffInput {
  organizerId: ID!
  memberId: ID!
}

input LeaveOrganizerInput {
  organizerId: ID!
}

extend type Mutation {
  "Needs TicketInvitation.edit."
  createTicketInvitation(input: CreateTicketInvitationInput!): NewTicketInvitation!
  "Refuses with linkUsed. Withdrawing twice changes nothing."
  withdrawTicketInvitation(input: WithdrawTicketInvitationInput!): TicketInvitation!
  "A guest session or an own account. A gift is paid at once. Otherwise pay the order."
  acceptTicketInvitation(input: AcceptTicketInvitationInput!): Order!
  "Needs OrganizationRole.edit. Refuses with staffLimit."
  createStaffInvitation(input: CreateStaffInvitationInput!): NewStaffInvitation!
  "Refuses with linkUsed. Withdrawing twice changes nothing."
  withdrawStaffInvitation(input: WithdrawStaffInvitationInput!): StaffInvitation!
  "Needs an own account."
  acceptStaffInvitation(input: AcceptStaffInvitationInput!): Organization!
  "Needs OrganizationRole.edit. An owner can't be removed: forbidden."
  removeStaff(input: RemoveStaffInput!): OrganizerTeam!
  "Only for staff. An owner gets forbidden."
  leaveOrganizer(input: LeaveOrganizerInput!): Boolean!
}
```

### New errors

| Code | When |
| :--- | :--- |
| `codeNotValid` | The discount code is unknown, paused, too early, too late or used up. One answer for all |
| `codeTaken` | This concert has this code already |
| `codeLimit` | This concert has 50 codes |
| `giftLimit` | More gift tickets than the setting allows |
| `invitationLimit` | This concert has 100 open links |
| `linkUsed` | Withdrawing a link that someone accepted |
| `staffLimit` | An organiser has 20 staff and open staff links together |
| `alreadyMember` | The caller works for this organiser already |

`linkExpired` exists. It is also the answer for a link that is wrong, withdrawn, used by someone else or too old.

## 6. Permissions

| Permission | Owner | Staff | Support | Admin |
| :--- | :--- | :--- | :--- | :--- |
| `PlatformSettings.view` | No | No | Yes | Yes |
| `PlatformSettings.edit`, `PlatformIncome.view` | No | No | No | Yes |
| `Payout.view` | Own | No | No | Every organiser |
| `PayoutAccount.edit`, `DiscountCode.edit` | Own | No | No | No |
| `TicketInvitation.edit`, `OrganizationRole.edit` | Own | No | No | No |

- **The shared demo owner** gets `sharedAccount` for everything in the last two rows, as for a cancellation. Otherwise visitors change each other's examples, or sign strangers up.
- **A blocked organiser** can't make a code or a link: `organizerBlocked`. Pausing, withdrawing and removing still work. Its links and payouts stop until the block ends.

## 7. Settings, Promotions and the Terms of a Concert
- **Each change of the settings adds a row.** Nothing is overwritten, so the history shows who changed what. The first row comes from the migration: `en`, `EUR`, 400 and 99.
- **Limits:** a fee of 0 to 2,000 basis points and 0 to 500 cents.
- **The language** is `en` only, until we translate our texts. Emails, dates and amounts read this setting now, so another language later needs only its texts. Any other value is `invalidInput`.
- **The currency** is `EUR`, `GBP` or `USD`. It replaces `currencyOf`, which chose the currency by the country of the venue. A draft gets it when it is saved. When it has changed since, publishing is `notReady`: the owner looks at the prices and saves again. Concerts on sale keep theirs, and `Place.priceCurrency` gives the currency of the site. Moving to a venue in another country is now allowed.
- **Publishing saves `MusicEventTerms`** in the same transaction: the fee of that moment. Every order of that concert starts from this fee, and a promotion can only lower it.
- **A promotion** counts for all concerts, also those already on sale, at the moment that the order is placed. When several count, the one that lowers the fee of that ticket most wins. They are never added up.
- **Other numbers stay in the code,** next to each other: the payout 7 days after the concert, the costs of 32 cents per payment, and the periods for refunds of RFC-006.
- **Demo data:** one promotion that has ended, so a new environment starts with the normal fee.

## 8. The Price of a Ticket
All amounts are per ticket, in whole cents, and calculated in one function:

1. `discount`: the percentage of the price, or the amount. It never brings the price below 100 cents. Without a code it is 0.
2. `net = price - discount`. This is for the organiser.
3. `fee`: `net × basis points / 10,000`, rounded half up, plus the fixed part. Then the promotion: minus its amount but never below 0, or times `(100 - percentage) / 100`, rounded half up. For a gift, the discount is the whole price and the fee is 0.
4. The customer pays `net + fee`.

`OrderItem` saves the price, the discount and the fee at that moment, so the end of a promotion never changes an order that exists. Every line has one discount per ticket, so any ticket can go back without dividing cents.

### Using a code
- **A code belongs to one concert, and counts for all its ticket types.** An order has one code. It can't be used with a link.
- **`placeOrder`** raises `uses` with one statement that also checks the status, the period and the maximum. When no row comes back: `codeNotValid`, and everything is undone.
- **A use comes back** when an unpaid order ends, in the function that releases the hold. It doesn't come back after a refund.
- **The order of the locks is always** order, code, seats, ticket types, pools. Releasing also takes the code before the counters. Otherwise two purchases could wait for each other forever.
- **`requestHash`** includes the code only when there is one, so old hashes stay true.
- **A code never changes,** except pausing and resuming. For another value, make a new code.

## 9. Money Back

| Reason | The customer gets | From the organiser | From Stagedoor |
| :--- | :--- | :--- | :--- |
| `requested` | The net price | The net price | Nothing. The fee stays |
| `eventCancelled`, `eventMoved` | The net price and the fee | The net price, and once per payment the payment costs | The fee |
| `latePayment` | Everything | Nothing: there was no sale | Nothing |

- **`returnAndRefund` stays the one way.** `Refund` and `RefundItem` get `feeInCents`, the part of the amount that is our fee.
- **When an owner accepts an old request while `refundOption` is `atOnce`,** the reason becomes `eventMoved`. So a customer never gets less because they asked before the move.
- **A ticket that went back earlier** keeps its result when the concert is cancelled later.
- **A gift** has `refundOption: atOnce` until the start: the place is free again, and there is no `Refund`. The emails leave out the sentence about money.

## 10. Balance and Payouts
**Billing is the new module** of ADR-005. It owns the settings, the promotions, the terms, the balance and the payouts. Catalog and Orders call it. Billing calls only Identity. What it needs to know about concerts and open requests, the worker passes in as functions, as `createServer` does today.

**`BalanceEntry` is only added, never changed,** except its `payoutId`, which is set once. It holds only the money of the organiser, so our fee isn't in it.

| Kind | When | Amount |
| :--- | :--- | :--- |
| `sale` | In the transaction that makes an order `paid`. Not for a gift | The sum of the net prices |
| `refund` | In the transaction that saves the `Refund` | Minus the net prices |
| `paymentCost` | With a refund for a cancellation or a move, once per payment | Minus 32 cents |

**The job `makePayouts`** runs every minute, one transaction per organiser and currency:

1. Lock the `PayoutAccount`. Stop when there is none, it isn't usable yet, or the organiser is blocked.
2. Take the entries without a payout, of concerts that are **ready**: cancelled, or over for 7 days. A concert that is postponed isn't ready. A concert with a request that is `open` or `inReview` isn't ready either.
3. When the sum is above zero, save a `Payout` and set its ID on exactly these entries. Otherwise leave them for the next time, so a debt is taken from the next payout.

**A concert is over** at its `endDate`, or 6 hours after its start when it has none.

**`sendPayouts`** sends open payouts to the payment simulator, and works like `finishRefunds`: its own job, the ID with the attempt number as key, and failed ones again. The simulator gets `PUT /payouts/:id`, which answers the same for the same ID.

**A new payout account** can be used after 3 days, also when it replaces one. So someone who takes over an account can't send the next payout to themselves at once. The first account of an organiser has no wait. We keep the last four digits, and never the whole number.

## 11. Links
**Both kinds of code** are random, 32 bytes, and shown once. We save only the hash, and never log the code. The dashboard makes the link, `/tickets-for-you?code=…` or `/join?code=…`. The page takes the code out of the address at once, as in RFC-003.

### Tickets
- **Making a link** holds the tickets as `placeOrder` does, with the same checks of seats and counters. The `Reservation` has `ticketInvitationId` and no order yet. It ends after 7 days, or at the start of the concert when that is earlier.
- **The offer** may be paused, or its sale may be over: this is how an owner gives away what is left. The concert must be published, not cancelled and not started.
- **`giftLimit`** counts the gift tickets of open links and those that are still valid. It locks the terms of the concert, so two links at once can't pass it.
- **Accepting,** in one transaction: lock the invitation, check the concert, save the Order and its item, and set `orderId` on the same reservation. No counter or seat changes, so nobody can come in between.
- **To pay:** the order is `paymentDue`, and the tickets stay held until the link would end, with at least 10 minutes. Then `payOrder` works as always. When the customer lets go, the tickets are on sale again and the link is used.
- **A gift:** the order is `paid` at once, with a total of 0 and no `Payment`. The step after a payment (confirm the hold, make tickets, send the confirmation) becomes one function that both ways use. The email and the account follow the rules of `payOrder`.
- **Accepting twice** by the same person gives the same order. The key of the order is made from the ID of the invitation.
- **`alreadyHolding`** stays: one unpaid order per person and concert.
- **When a link ends or is withdrawn,** the hold is released. The job for late holds does it, after those of orders.
- **After a cancellation,** the job of RFC-006 also withdraws the open links. `dateHandled` is set only when no link is `open`, checked in the same statement as the orders. So a person who accepts at the same moment is found in the next run.
- **`TicketSales.held`** includes the tickets of open links.

### Staff
- **The link gives only the role staff.** The person needs an own account. A shared account gets `sharedAccount`.
- **Accepting** locks the invitation, saves the `OrganizationRole`, and closes the invitation. The owner sees the name, never the address.
- **Removing** sets `dateEnded`. Permissions are read at every request, so it works at once.
- **`createOrganizer`** now counts only roles as owner. So staff can also start their own organiser.

## 12. Tables

| Module | Table | What is new |
| :--- | :--- | :--- |
| **Billing** | PlatformSettings | New: the fields of section 5, `changedByUserId`, `reason` |
| | FeePromotion | New: the fields of section 5 |
| | MusicEventTerms | New: `musicEventId`, `organizerId`, `feeBasisPoints`, `feeInCents` |
| | BalanceEntry | New: `organizerId`, `musicEventId`, `kind`, `amountInCents`, `priceCurrency`, `sourceId`, `payoutId` |
| | PayoutAccount | New: `organizerId`, `holderName`, `maskedNumber`, `usableFrom`, `dateEnded` |
| | Payout | New: `organizerId`, `payoutAccountId`, `amountInCents`, `priceCurrency`, `payoutStatus`, `attemptNumber`, `dateCompleted` |
| **Identity** | StaffInvitation | New: `organizationId`, `roleId`, `label`, `tokenHash`, `invitedByUserId`, `acceptedByUserId`, `invitationStatus`, `expires` |
| | Permission, RolePermission | Section 6 |
| **Orders** | DiscountCode | New: `musicEventId`, and the fields of section 5 |
| | TicketInvitation | New: `musicEventId`, `offerId`, `kind`, `label`, `ticketCount`, `tokenHash`, `createdByUserId`, `invitationStatus`, `expires`, `orderId` |
| | Order | `discountCodeId` |
| | OrderItem | `discountInCents`, `feeInCents` |
| | Refund, RefundItem | `feeInCents` |
| **Inventory** | Reservation | `orderId` may be empty, `ticketInvitationId` |
| | ReservationItem | `orderItemId` may be empty while there is no order |

**The database refuses:**
- a second row of settings with the same version, and values outside the limits of section 7
- a second row of terms for one concert
- a second `BalanceEntry` with the same kind and source: the payment for a sale or its costs, and the refund for a refund
- a `sale` of zero or below, and a `refund` or `paymentCost` above zero
- a payout of zero or below, and a second active `PayoutAccount` for one organiser
- the same code twice for one concert, in capitals or not, and `uses` below 0 or above `maximumUses`
- a discount above the price, and a fee when the net price is 0
- a `RefundItem.feeInCents` or `Refund.feeInCents` below 0, or above its own amount
- a reservation without an order and without an invitation
- an `accepted` ticket link without an order, or the other way round

**Rows that exist:** a published concert gets terms with a fee of 0, so its prices don't change. Order items and refunds get a discount and a fee of 0. Every completed payment with an order that was `paid` gets its `sale`, and every refund of tickets its `refund`. A late payment gets neither.

**AuditEntry:** `PlatformSettings.changed`, `FeePromotion.started` and `.ended`, `PayoutAccount.changed`, `DiscountCode.created`, `.paused` and `.resumed`, `TicketInvitation.created` and `.withdrawn`, `OrganizationRole.invited`, `.joined`, `.removed` and `.left`. It never has a code of a link or an account number.

**New prefixes of IDs:** `pro_` (FeePromotion), `dis_` (DiscountCode), `bal_` (BalanceEntry), `out_` (Payout), `inv_` (TicketInvitation), `sti_` (StaffInvitation), `mem_` (OrganizerMember).

## 13. What the Screens Need (built later)

| Screen | From the API |
| :--- | :--- |
| Every page: the language and the currency | `siteSettings` |
| Platform: settings, promotions, what we earned | `platformSettings`, `feePromotions`, `platformIncome`, and their changes |
| A concert: a field for a code | `discountedOffers`, `placeOrder` |
| The dashboard: what the customer pays, codes | `fee`, `customerPrice`, `discountCodes` |
| The dashboard: money | `organizerFinance`, `balanceEntries`, `setPayoutAccount` |
| The dashboard: "Share tickets", and the link to copy | `ticketInvitations`, `createTicketInvitation` |
| "Tickets for you" | `linkedTicketInvitation`, `acceptTicketInvitation`, `payOrder` |
| The dashboard: my team. The page "Join" | `organizerTeam`, `linkedStaffInvitation`, `acceptStaffInvitation` |

## 14. How We Test It
We need no new type of test. The coder writes the tests.

| Risk | Test | Level |
| :--- | :--- | :--- |
| **A cent gets lost or appears** | Many prices, codes and fees: the customer's payment is always the organiser's part plus our fee. After any mix of refunds, payments minus refunds equals the balance plus the fees kept, plus the payment costs charged | Code and API |
| A price changes after the sale starts | Change the fee and the currency with a concert on sale and with a draft. A promotion lowers the price, and its end brings the old price back | API |
| The wrong promotion | Two at once, an amount in another currency, and an order just before and after the period and after an early end | API |
| **A code is used too often** | 50 guests use the last 5 uses at once. A use that comes back from an expired order | API |
| Purchases wait for each other forever | 50 guests buy and let go at once, with one code and shared places | API |
| **The wrong amount goes back** | Each reason of section 9, with and without a code, for one ticket and then the rest | API |
| **An organiser is paid twice, too early or too much** | Two workers at once. Stop after each step. A refund during a payout. An open request, a postponed concert, and a debt | API |
| A changed payout account takes the money | A payout before and after the 3 days | API |
| **Tickets of a link are sold twice, or lost** | Two people accept at once. Accept and withdraw at once. The link ends while someone pays | API |
| A link slips past the cancellation | Accept, both kinds, while the owner cancels. At the end no ticket is valid and no link is open | API |
| Too many gifts | Two links at once, just below the limit | API |
| **A role can do too much** | Every new query and change, for the guest, owner, staff, removed staff, an owner of another organiser, support, admin, a shared owner and nobody | API |
| Someone uses a link of another person | A wrong, used, withdrawn and expired code, for tickets and for staff | API |
| A real bank number or a code is saved | Another form of number is refused. Read the logs and the tables for the codes | API |
| Old data breaks | The migration, on a database with paid, refunded and late orders | API |
| Everything together | The example of section 1 | Requests |

## 15. How We Build It
**Two pull requests, one after the other, each by a coder who starts fresh.** Together they are too much for one session, because each action reads the whole conversation again.

| | What | Commits |
| :--- | :--- | :--- |
| **A** | **The money** (step 17) | 1. Settings, promotions and terms. 2. The fee in prices, orders and refunds. 3. Discount codes. 4. The balance and payouts. 5. The Bruno folder "Fees, codes and payouts" |
| **B** | **The links** (step 18) | 1. Tickets with a link, to pay and as a gift. 2. Staff. 3. The Bruno folder "Share tickets and add staff" |

**The reviewer looks once, in B,** at everything of A and B about money, tickets, permissions and links. Nothing is online yet, so A can be merged before that.

## 16. Not in These Steps

| Not now | When, and how it fits |
| :--- | :--- |
| **An organiser who pays the fee for the customer** | Later, when someone asks. The terms then say who pays |
| **A promotion that is larger than our fee,** such as 10% off every ticket | Later. The Owner then decides who pays: Stagedoor or the organisers. `FeePromotion` gets a field for it |
| **A lower fee for new organisers only** | Later, when someone asks |
| **Texts in another language, and several currencies at once** | Later |
| **A paid place in the search results** | Later. The complete design calls this Promotion. Ours is `FeePromotion` |
| **A code for one ticket type, or one use per customer** | Later |
| **A second owner, or giving an organiser to someone else** | Later. `StaffInvitation` has a role already |
| **Taxes and invoices** | Not planned |
