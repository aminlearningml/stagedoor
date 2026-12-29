# RFC-007: Fees, Discount Codes, Payouts and Links

**Status:** Approved

This is the design of steps 17 to 20 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-004](../adr/004-idempotent-purchases.md) and [ADR-005](../adr/005-later-modules-and-waiting-room.md), and continues where [RFC-006](006-seats-changes-and-refunds.md) stops.

**In short:** Stagedoor earns a fee and pays organisers, in several currencies. An admin changes the fee and starts promotions without a new release. Employees of an organiser can do the daily work. Customers and organisers share tickets with a link, to pay or as a gift. Emails come in the language of the customer. All money is simulated. We build only the backend.

# Part 1: For the Owner

## 1. An Example
Stagedoor asks 4% and €0.99 per ticket. For her concert, Ana asks €40, so customers see €42.59. Then an admin starts a promotion for a week: €1.00 off our fee, for every ticket of every concert. Customers now see €41.59.

| What happens | Money |
| :--- | :--- |
| Ben buys two tickets with Ana's code SPRING10 (10% off) | He pays 2 × (€36.00 + €1.43) = **€74.86** |
| Ben is ill and returns one. Ana accepts | He gets **€36.00**. The fee stays |
| Joris works for Ana. He sends Mila a link for one unsold ticket, to pay | Mila pays **€41.59** |
| Ben sends his other ticket to Noa with a link, to pay | Noa pays **€37.43**, and Ben gets **€37.43** back |
| The concert takes place. 7 days later, Ana is paid | €36.00 + €40.00 = **€76.00** |
| Stagedoor keeps the fees | 2 × €1.43 + €1.59 = **€4.45** |

With a gift, Noa pays nothing and Ben gets nothing back.

## 2. User Stories

| # | As | I can | It works when |
| :--- | :--- | :--- | :--- |
| **F1** | an admin | change the fee, with a fixed part per currency, and the languages of the site | New concerts use the new fee. Concerts on sale keep theirs |
| **F2** | an admin | start and end a promotion for all concerts in a period: an amount or a percentage off our fee | Every ticket that someone starts to buy in that period is cheaper, also for concerts already on sale |
| **F3** | a customer | see the full price from the start | The price in the list is the price I pay |
| **F4** | an organiser | make, pause and resume a discount code | It works only for my concert, in its period, and not more often than I said |
| **F5** | a customer | use a code | I see the new price before I hold tickets |
| **F6** | an owner | see my balance, and get paid after the concert | Each amount says where it comes from |
| **F7** | an organiser | say how many tickets of a concert we may share ourselves, and share them with a link, to pay or as a gift | Those tickets are held for that person until the link ends |
| **F8** | a customer | send a ticket that I bought to a friend with a link, to pay or as a gift | My friend has their own ticket. When they pay, I get that money back |
| **F9** | the person with the link | take the ticket, also as a guest | It works once |
| **F10** | an owner | invite event managers with a link, and remove them | A removed person can do nothing from that moment |
| **F11** | an event manager | create and publish concerts, make codes and share tickets | I never see the income or the payouts |
| **F12** | an admin | see what Stagedoor earned | The fees that stay, per currency |
| **F13** | a customer | choose my language | My emails come in that language |

**An organiser** here means the owner or an event manager. An event manager is an employee. We called this role "staff" before.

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
| **1** | **Each concert has one currency,** that of its venue. Its fee, codes, refunds and payouts stay in it. We never convert | Converting needs exchange rates, and someone who carries the loss | A customer from Amsterdam pays pounds for London |
| **2** | **A concert keeps the fee that it was published with** | Nobody gets a higher price after the sale starts | A wrong fee stays in the concerts that are on sale |
| **3** | **A promotion lowers our fee,** by an amount or a percentage, for every concert at once. 100% means no fee | The organiser always gets the same, and we can never lose more than our fee | On a ticket of €40, a customer saves €2.59 at most |
| **4** | **The customer always pays the fee, and always sees it in the price** | One rule. An organiser who wants a round price lowers their own price | An organiser can't show "no fee" |
| **5** | **The money waits until 7 days after the concert,** and longer while a request for a refund is open | We rarely have to ask money back from an organiser | Organisers wait. A cancelled concert can still leave a small debt for payment costs |
| **6** | **An organiser shares at most 10 tickets per concert, and 4 per link.** They choose their own number up to that | Enough for a group, and useless for mass buying | A large guest list doesn't fit |
| **7** | **A customer buys the group first, and shares after that.** A friend who pays gives the money back to the customer | No tickets stay unpaid while friends decide, so bots can't hold them. There are never more than the 10 tickets of an order | The customer pays for everybody first |
| **8** | **A shared ticket costs what the customer paid, and can't be shared again** | Nobody can earn on a ticket | Ben can't sell a ticket for less, only give it away |
| **9** | **Event managers may publish. The owner keeps the income, the payouts, the team, cancelling, moving and refunds** | Employees do the daily work, and the owner decides about money | The owner must answer refunds. An event manager can give gifts away, 10 at most |
| **10** | **Event managers join with a link that the owner sends** | Our demo inbox can't deliver to another person's browser | Whoever opens the link first gets the role. The owner sees the name and can remove them |
| **11** | **English and Dutch first.** The list can grow | Every new language is one file with texts | Names of concerts stay as the organiser wrote them |

**Needed from outside:** nothing. There is no new website, library, account or key.

# Part 2: For the Coder and the Reviewer

## 5. The Contract

These are additions to `apps/backend/schema.graphql`. `extend` is only for this page. Every new type is `@cacheControl(maxAge: 0, scope: PRIVATE)`, unless it says something else.

### Settings and promotions

```graphql
"What every visitor may know about the site."
type SiteSettings @cacheControl(maxAge: 10, scope: PUBLIC) {
  "Such as en and nl. The first one is the default."
  languages: [String!]!
}

"The fixed part of the fee, per ticket, in one currency."
type CurrencyFee {
  "Such as EUR."
  priceCurrency: String!
  feeInCents: Int!
}

"What an admin can change without a release. The newest version counts."
type PlatformSettings {
  version: Int!
  dateCreated: DateTime!
  languages: [String!]!
  "Hundredths of a percent: 400 is 4%. The same in every currency."
  feeBasisPoints: Int!
  currencyFees: [CurrencyFee!]!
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
  "Only for an amount: it counts for concerts in this currency. A percentage counts for all."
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
  languages: [String!]!
  feeBasisPoints: Int!
  "Every currency that has a fee now, and new ones."
  currencyFees: [CurrencyFeeInput!]!
}

input CurrencyFeeInput {
  priceCurrency: String!
  feeInCents: Int!
}

input StartFeePromotionInput {
  name: String!
  kind: DiscountKind!
  value: Int!
  "For an amount."
  priceCurrency: String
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
  "Null without DiscountCode.edit or MusicEvent.viewIncome."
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

### Links for tickets and the team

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

"Tickets that an organiser or a customer shares with one person."
type TicketInvitation {
  id: ID!
  "A note such as \"Noa\". The person with the link doesn't see it."
  label: String!
  kind: TicketInvitationKind!
  invitationStatus: InvitationStatus!
  offerName: String!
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

"How many tickets the organiser shares themselves."
type OrganizerSharing {
  "Chosen by the organiser. 0 until they choose."
  ticketLimit: Int!
  "Open, or accepted and not given back."
  ticketsShared: Int!
  "The newest 100."
  invitations: [TicketInvitation!]!
}

"Someone who works for an organiser, without their address."
type OrganizerMember {
  id: ID!
  name: String!
  "owner or eventManager."
  roleName: String!
  dateJoined: DateTime!
}

type TeamInvitation {
  id: ID!
  label: String!
  invitationStatus: InvitationStatus!
  expires: DateTime!
}

type NewTeamInvitation {
  invitation: TeamInvitation!
  code: String!
}

type LinkedTeamInvitation {
  organizerName: String!
  roleName: String!
  expires: DateTime!
}

type OrganizerTeam {
  members: [OrganizerMember!]!
  "The newest 100."
  invitations: [TeamInvitation!]!
}

extend type OrganizerMusicEvent {
  "Null without TicketInvitation.edit."
  sharing: OrganizerSharing
}

extend enum TicketStatus {
  "Someone else has it now, through a link."
  shared
}

extend enum RefundReason {
  "A friend paid for the ticket."
  ticketShared
}

extend type Ticket {
  "The open or accepted link of this ticket, only for the customer who shares it."
  invitation: TicketInvitation
  "Whether the caller can share it with a friend now, with shareTicket."
  isShareable: Boolean!
}

extend type Query {
  "Without a session. Null when the link doesn't work any more."
  linkedTicketInvitation(code: String!): LinkedTicketInvitation
  "Needs OrganizationRole.edit. Null when the caller has nothing to do with it."
  organizerTeam(organizerId: ID!): OrganizerTeam
  "Without a session. Null when the link doesn't work any more."
  linkedTeamInvitation(code: String!): LinkedTeamInvitation
}

input SetSharedTicketLimitInput {
  musicEventId: ID!
  "0 to 10."
  ticketLimit: Int!
}

input ShareOfferInput {
  offerId: ID!
  kind: TicketInvitationKind!
  label: String!
  "1 to 4."
  ticketCount: Int!
  "For a seated area: as many as ticketCount."
  seatIds: [ID!]
}

input ShareTicketInput {
  ticketId: ID!
  kind: TicketInvitationKind!
  label: String!
}

input WithdrawTicketInvitationInput {
  ticketInvitationId: ID!
}

input AcceptTicketInvitationInput {
  code: String!
  "For a gift to a guest. Left out for an account, and for tickets to pay."
  email: String
}

input CreateTeamInvitationInput {
  organizerId: ID!
  label: String!
}

input WithdrawTeamInvitationInput {
  teamInvitationId: ID!
}

input AcceptTeamInvitationInput {
  code: String!
}

input RemoveMemberInput {
  organizerId: ID!
  memberId: ID!
}

input LeaveOrganizerInput {
  organizerId: ID!
}

extend type Mutation {
  "Needs TicketInvitation.edit. Not below what is shared already: invalidInput."
  setSharedTicketLimit(input: SetSharedTicketLimitInput!): OrganizerMusicEvent!
  "An organiser shares unsold tickets. Needs TicketInvitation.edit. Refuses with shareLimit."
  shareOffer(input: ShareOfferInput!): NewTicketInvitation!
  "A customer shares a ticket of their own order. Refuses with notShareable."
  shareTicket(input: ShareTicketInput!): NewTicketInvitation!
  "For who may share it. Refuses with linkUsed. Withdrawing twice changes nothing."
  withdrawTicketInvitation(input: WithdrawTicketInvitationInput!): TicketInvitation!
  "A guest session or an own account. A gift is paid at once. Otherwise pay the order."
  acceptTicketInvitation(input: AcceptTicketInvitationInput!): Order!
  "Needs OrganizationRole.edit. Refuses with teamLimit."
  createTeamInvitation(input: CreateTeamInvitationInput!): NewTeamInvitation!
  "Refuses with linkUsed. Withdrawing twice changes nothing."
  withdrawTeamInvitation(input: WithdrawTeamInvitationInput!): TeamInvitation!
  "Needs an own account."
  acceptTeamInvitation(input: AcceptTeamInvitationInput!): Organization!
  "Needs OrganizationRole.edit. An owner can't be removed: forbidden."
  removeMember(input: RemoveMemberInput!): OrganizerTeam!
  "Only for an event manager. An owner gets forbidden."
  leaveOrganizer(input: LeaveOrganizerInput!): Boolean!
}
```

### Language

```graphql
input SetLanguageInput {
  "One of siteSettings.languages. Otherwise invalidInput."
  language: String!
}

extend type Mutation {
  "For a guest or an own account. Returns the language."
  setLanguage(input: SetLanguageInput!): String!
}

extend type User {
  language: String!
}
```

### New errors

| Code | When |
| :--- | :--- |
| `codeNotValid` | The discount code is unknown, paused, too early, too late or used up. One answer for all |
| `codeTaken` | This concert has this code already |
| `codeLimit` | This concert has 50 codes |
| `shareLimit` | More tickets than the organiser chose to share |
| `notShareable` | The ticket isn't valid, has an open link or a waiting request, came through a link itself, or the concert is cancelled or started |
| `ticketShared` | Asking money back for a ticket while a friend is paying for it |
| `linkUsed` | Withdrawing a link that someone accepted |
| `teamLimit` | An organiser has 20 event managers and open links for them together |
| `alreadyMember` | The caller works for this organiser already |

`linkExpired` exists. It is also the answer for a link that is wrong, withdrawn, used by someone else or too old.

## 6. Permissions

| Permission | Owner | Event manager | Support | Admin |
| :--- | :--- | :--- | :--- | :--- |
| `PlatformSettings.view` | No | No | Yes | Yes |
| `PlatformSettings.edit`, `PlatformIncome.view` | No | No | No | Yes |
| `Payout.view` | Own | No | No | Every organiser |
| `MusicEvent.publish` (exists) | Own | **Own** | No | No |
| `DiscountCode.edit`, `TicketInvitation.edit` | Own | Own | No | No |
| `PayoutAccount.edit`, `OrganizationRole.edit` | Own | No | No | No |

- **An event manager can now publish.** This replaces that rule in [RFC-004](004-organiser-dashboard.md). Income, cancelling, moving and refunds stay with the owner.
- **The role gets the name `eventManager`** in the table `Role`, with one migration. It was `staff`. The demo address `staff@example.com` stays.
- **The shared demo accounts** get `sharedAccount` for everything in the last two rows. Otherwise visitors change each other's examples, or sign strangers up. They can publish, as the demo owner can today.
- **A blocked organiser** can't make a code or a link: `organizerBlocked`. Pausing, withdrawing and removing still work. Its links and payouts stop until the block ends.

## 7. Settings, Promotions and the Terms of a Concert
- **Each change of the settings adds a row.** Nothing is overwritten, so the history shows who changed what. The first row comes from the migration: `en`, 400 basis points, and 99 cents for EUR, GBP and USD. Step 19 adds `nl`.
- **Limits:** a fee of 0 to 2,000 basis points and 0 to 500 cents.
- **Currencies:** `currencyOf` stays, so the country of the venue decides, as today. A currency that has a fee can't be left out later. A new currency needs its country in the code and its fee in the settings. Without a fee, publishing is `notReady`.
- **Languages:** only languages that have all texts, and `en` always stays.
- **Publishing saves `MusicEventTerms`** in the same transaction: the fee of that moment, in the currency of the concert. Every order of that concert starts from this fee, and a promotion can only lower it.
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
| `ticketShared` | The net price and the fee | Nothing in the end: the friend's sale and this refund are equal | Nothing in the end |
| `latePayment` | Everything | Nothing: there was no sale | Nothing |

- **`returnAndRefund` stays the one way.** `Refund` and `RefundItem` get `feeInCents`, the part of the amount that is our fee.
- **When an owner accepts an old request while `refundOption` is `atOnce`,** the reason becomes `eventMoved`. So a customer never gets less because they asked before the move.
- **A ticket that went back earlier** keeps its result when the concert is cancelled later.
- **Whoever has the ticket can give it back. The money goes to whoever paid.** So for a gift of a customer, the friend asks, and the `Refund` is on the payment of the customer. Both get the email. This holds for a cancellation too.
- **A gift of an organiser** has `refundOption: atOnce` until the start: the place is free again, and there is no `Refund`. The email leaves out the sentence about money.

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
**Every code** is random, 32 bytes, and shown once. We save only the hash, and never log the code. The page of the link, `/tickets-for-you?code=…` or `/join?code=…`, takes the code out of the address at once, as in RFC-003. A link works for 7 days, or until the start of the concert when that is earlier.

### What both ways of sharing have in common
- **One table, `TicketInvitation`,** with `sharedBy`: `organizer` or `customer`, and `kind`: `paid` or `gift`. So one query can later tell how many customers split an order, and how. There is no dashboard for it.
- **The friend always gets an own Order.** So the confirmation, "My orders", the emails after a change and the refunds work without new code.
- **A gift** makes that order `paid` at once, with a total of 0 and no `Payment`. The step after a payment (confirm, make tickets, send the confirmation) becomes one function that every way uses. The email and the account follow the rules of `payOrder`.
- **Accepting twice** by the same person gives the same order. The key of the order is made from the ID of the invitation.
- **`alreadyHolding`** stays: one unpaid order per person and concert.
- **After a cancellation,** the job of RFC-006 also withdraws the open links. `dateHandled` is set only when no link is `open`, checked in the same statement as the orders. So a person who accepts at the same moment is found in the next run.

### An organiser shares
- **The limit:** `ticketLimit` is 0 until the organiser chooses 1 to 10. It counts the tickets of open links, and accepted ones that are held or valid. It has a row lock, so two links at once can't pass it. The 10 and the 4 per link are constants in the code.
- **Making a link** holds the tickets as `placeOrder` does, with the same checks of seats and counters. The `Reservation` has `ticketInvitationId` and no order yet. `TicketSales.held` includes it.
- **The offer** may be paused, or its sale may be over: this is how an organiser gives away what is left. The concert must be published, not cancelled and not started.
- **Accepting,** in one transaction: lock the invitation, check the concert, save the Order and its item, and set `orderId` on the same reservation. No counter or seat changes, so nobody can come in between.
- **To pay:** the tickets stay held until the link would end, with at least 10 minutes. When the friend lets go, they are on sale again and the link is used.
- **When a link ends or is withdrawn,** the hold is released. The job for late holds does it, after those of orders.

### A customer shares
One link is for one ticket of a `paid` order. Ben keeps his ticket until Noa has hers, so nothing gets lost when she doesn't pay.

- **A gift, when Noa accepts:** in one transaction, Ben's ticket becomes `shared`, and Noa's order gets a new valid ticket with the same seat. No counter changes.
- **To pay, when Noa accepts:** her order is `paymentDue` for 10 minutes, with the price, the discount and the fee of Ben's order item. Its reservation has `isTransfer`: it holds nothing itself, so releasing it changes no counter or seat, and `TicketSales.held` leaves it out.
- **When she has paid,** the transaction that finishes the payment moves the ticket as for a gift, and saves a `Refund` for Ben with the reason `ticketShared`, for all that he paid for that ticket. The balance gets a `sale` and a `refund` that are equal. Stagedoor carries the costs of the second payment.
- **When Ben's ticket isn't valid any more,** or she pays too late, her payment is a late payment and goes back (ADR-004).
- **When she lets go or doesn't pay,** Ben still has his ticket, and can make a new link.
- **Ben asks money back for a ticket with an open link:** the link is withdrawn. While Noa is paying, it is `ticketShared`.
- **An order with only `shared` tickets** stays `paid`. It becomes `cancelled` when all tickets that came from it have gone back.
- **Ben gets an email when Noa has her ticket,** with the template `ticketShared`, and the amount when she paid.
- **The order of the locks:** first the order of the friend, then the order of the customer, then the invitation. A step that starts at the customer's order never locks the friend's order.

### The team
- **The link gives only the role of event manager.** The person needs an own account. A shared account gets `sharedAccount`.
- **Accepting** locks the invitation, saves the `OrganizationRole`, and closes the invitation. The owner sees the name, never the address.
- **Removing** sets `dateEnded`. Permissions are read at every request, so it works at once.
- **`createOrganizer`** now counts only roles as owner. So an event manager can also start their own organiser.

## 12. Languages
- **`User.language`** is for guests and accounts. It is `en` until someone chooses. Signing up takes the language of the guest.
- **An email is written when it is sent,** in the language that the person has then. The texts of all templates move to one file per language, with the same keys. The check of the types refuses a file with a missing key. Dates and amounts follow the language.
- **Errors** already have a code. Screens translate the code, and the sentence in the answer stays English, for developers.
- **The ready amounts in the API,** such as `price`, stay in the English form. A screen in another language makes its own from the cents and the currency.
- **Names** of concerts, venues and ticket types are not translated.

## 13. Tables

| Module | Table | What is new |
| :--- | :--- | :--- |
| **Billing** | PlatformSettings, CurrencyFee | New: the fields of section 5, `changedByUserId`, `reason` |
| | FeePromotion | New: the fields of section 5 |
| | MusicEventTerms | New: `musicEventId`, `organizerId`, `feeBasisPoints`, `feeInCents` |
| | BalanceEntry | New: `organizerId`, `musicEventId`, `kind`, `amountInCents`, `priceCurrency`, `sourceId`, `payoutId` |
| | PayoutAccount | New: `organizerId`, `holderName`, `maskedNumber`, `usableFrom`, `dateEnded` |
| | Payout | New: `organizerId`, `payoutAccountId`, `amountInCents`, `priceCurrency`, `payoutStatus`, `attemptNumber`, `dateCompleted` |
| **Identity** | User | `language` |
| | TeamInvitation | New: `organizationId`, `roleId`, `label`, `tokenHash`, `invitedByUserId`, `acceptedByUserId`, `invitationStatus`, `expires` |
| | Role, Permission, RolePermission | Section 6 |
| **Orders** | DiscountCode | New: `musicEventId`, and the fields of section 5 |
| | TicketInvitation | New: `sharedBy`, `kind`, `musicEventId`, `offerId`, `ticketId` (only for a customer), `label`, `ticketCount`, `tokenHash`, `createdByUserId`, `invitationStatus`, `expires`, `orderId` |
| | SharedTicketLimit | New: `musicEventId`, `ticketLimit` |
| | Order | `discountCodeId` |
| | OrderItem | `discountInCents`, `feeInCents` |
| | Refund, RefundItem | `feeInCents`, and the reason `ticketShared` |
| **Inventory** | Reservation | `orderId` may be empty, `ticketInvitationId`, `isTransfer` |
| | Ticket | The status `shared` |
| | ReservationItem | `orderItemId` may be empty while there is no order |
| **Notifications** | Notification | The template `ticketShared` |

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
- a second link that is `open` for one ticket, and a link of a customer without a ticket
- a `ticketLimit` below 0 or above 10

**Rows that exist:** a published concert gets terms with a fee of 0, so its prices don't change. Order items and refunds get a discount and a fee of 0. Every completed payment with an order that was `paid` gets its `sale`, and every refund of tickets its `refund`. A late payment gets neither.

**AuditEntry:** `PlatformSettings.changed`, `FeePromotion.started` and `.ended`, `PayoutAccount.changed`, `DiscountCode.created`, `.paused` and `.resumed`, `TicketInvitation.created` and `.withdrawn` for those of an organiser, `OrganizationRole.invited`, `.joined`, `.removed` and `.left`. It never has a code of a link or an account number.

**New prefixes of IDs:** `pro_` (FeePromotion), `dis_` (DiscountCode), `bal_` (BalanceEntry), `out_` (Payout), `inv_` (TicketInvitation), `tin_` (TeamInvitation), `mem_` (OrganizerMember).

## 14. What the Screens Need (built later)

| Screen | From the API |
| :--- | :--- |
| Every page: choose a language | `siteSettings`, `setLanguage` |
| Platform: settings, promotions, what we earned | `platformSettings`, `feePromotions`, `platformIncome`, and their changes |
| A concert: a field for a code | `discountedOffers`, `placeOrder` |
| The dashboard: what the customer pays, codes | `fee`, `customerPrice`, `discountCodes` |
| The dashboard: money | `organizerFinance`, `balanceEntries`, `setPayoutAccount` |
| The dashboard: "Share tickets", and the link to copy | `sharing`, `setSharedTicketLimit`, `shareOffer` |
| My order: "Send to a friend" | `Ticket.invitation`, `shareTicket`, `withdrawTicketInvitation` |
| "Tickets for you" | `linkedTicketInvitation`, `acceptTicketInvitation`, `payOrder` |
| The dashboard: my team. The page "Join" | `organizerTeam`, `linkedTeamInvitation`, `acceptTeamInvitation` |

## 15. How We Test It
We need no new type of test. The coder writes the tests.

| Risk | Test | Level |
| :--- | :--- | :--- |
| **A cent gets lost or appears** | Many prices, codes and fees: the customer's payment is always the organiser's part plus our fee. After any mix of refunds, payments minus refunds equals the balance plus the fees kept, plus the payment costs charged | Code and API |
| A price changes after the sale starts | Change the fee with a concert on sale and with a draft, in two currencies. A promotion lowers the price, and its end brings the old price back | API |
| The wrong promotion | Two at once, an amount in another currency, and an order just before and after the period and after an early end | API |
| **A code is used too often** | 50 guests use the last 5 uses at once. A use that comes back from an expired order | API |
| Purchases wait for each other forever | 50 guests buy and let go at once, with one code and shared places | API |
| **The wrong amount goes back** | Each reason of section 9, with and without a code, for one ticket and then the rest | API |
| **An organiser is paid twice, too early or too much** | Two workers at once. Stop after each step. A refund during a payout. An open request, a postponed concert, and a debt | API |
| A changed payout account takes the money | A payout before and after the 3 days | API |
| **Tickets of a link are sold twice, or lost** | Two people accept at once. Accept and withdraw at once. The link ends while someone pays | API |
| A link slips past the cancellation | Accept, both kinds, while the owner cancels. At the end no ticket is valid and no link is open | API |
| Too many shared tickets | Two links at once, just below the limit. A lower limit than what is shared | API |
| **A ticket is there twice, or for nobody** | A friend pays while the customer asks money back, withdraws or gives it to someone else, and while the concert is cancelled. At the end each seat has one valid ticket or none | API |
| **The wrong person gets the money** | A gift and a paid ticket, each after a cancellation, a move and a request | API |
| Someone earns on a ticket, or shares it again | A ticket bought with a code, and one that came through a link | API |
| An email in the wrong language, or half translated | Each template in each language, and a change of language before sending | Code |
| **A role can do too much** | Every new query and change, for the guest, owner, event manager, a removed one, an owner of another organiser, support, admin, a shared owner and nobody | API |
| Someone uses a link of another person | A wrong, used, withdrawn and expired code, for tickets and for the team | API |
| A real bank number or a code is saved | Another form of number is refused. Read the logs and the tables for the codes | API |
| Old data breaks | The migration, on a database with paid, refunded and late orders | API |
| Everything together | The example of section 1 | Requests |

## 16. How We Build It
**Four pull requests, one after the other, each by a coder who starts fresh.** The links of customers and of organisers together are too much for one session, because each action reads the whole conversation again. The languages are small and come before the last part, because that part adds an email.

| | What | Commits |
| :--- | :--- | :--- |
| **A** | **The money** (step 17) | 1. Settings, promotions and terms. 2. The fee in prices, orders and refunds. 3. Discount codes. 4. The balance and payouts. 5. The Bruno folder "Fees, codes and payouts" |
| **B** | **The team and links of organisers** (step 18) | 1. Event managers who publish, and the links for the team. 2. Links for unsold tickets. 3. The Bruno folder "A team that shares tickets" |
| **C** | **Languages** (step 19) | One commit: the texts per language, and `setLanguage` |
| **D** | **Links of customers** (step 20) | 1. A gift. 2. A friend who pays. 3. Refunds and cancellations. 4. The Bruno folder "Share tickets with friends" |

**The reviewer looks twice:** in B at A and B, and in D at D. Nothing is online yet, so A can be merged before that.

## 17. Not in These Steps

| Not now | When, and how it fits |
| :--- | :--- |
| **An organiser who pays the fee for the customer** | Later, when someone asks. The terms then say who pays |
| **A promotion that is larger than our fee,** such as 10% off every ticket | Later. The Owner then decides who pays: Stagedoor or the organisers. `FeePromotion` gets a field for it |
| **A lower fee for new organisers only** | Later, when someone asks |
| **Paying in another currency than that of the concert** | Later. It needs exchange rates |
| **Tickets that are held while a whole group pays** | Later, if customers ask. Our own table shows how many split |
| **A paid place in the search results** | Later. The complete design calls this Promotion. Ours is `FeePromotion` |
| **A code for one ticket type, or one use per customer** | Later |
| **A second owner, or giving an organiser to someone else** | Later. `TeamInvitation` has a role already |
| **Taxes and invoices** | Not planned |
