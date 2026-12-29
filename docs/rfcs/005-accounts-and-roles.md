# RFC-005: Accounts and Roles

**Status:** Approved

This is the design of step 14 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-006](../adr/006-tech-stack.md) and [ADR-010](../adr/010-tests-and-requests.md), and continues where [RFC-004](004-organiser-dashboard.md) stops.

**In short:** everybody can have an account, and a role decides what they may do. We build only the backend.

# Part 1: For the Owner

## 1. An Example
Ana buys two tickets as a guest. Then she signs up, and says yes to "Add your order to this account?" A week later she buys again without signing in. That order is in her account too. She starts the organiser "Ana Live" and publishes a concert. She sends the link to her friends. When she forgets her password, she sets a new one with an email.

## 2. User Stories

| # | As | I can | It works when |
| :--- | :--- | :--- | :--- |
| **A1** | a guest | sign up, and choose once if my orders come with me | I am signed in. After a yes, "My orders" shows them |
| **A2** | a customer with an account | buy tickets, and see my orders on every device | The order and its email are there after I sign in |
| **A3** | a customer who is not signed in | buy, and find the order in my account later | I use a browser that knows my account, and the address of my account |
| **A4** | someone who forgot the password | set a new one with a link in an email | All old sessions stop |
| **A5** | a customer | start my own organiser and sell tickets | Anybody with the link can buy. The front page and search don't show the concert |
| **A6** | support | look at an account, an order or an organiser | I can change nothing |
| **A7** | an admin | also block an account or an organiser, and end the block | It works at once, and the audit log has my reason |

## 3. How an Order Finds the Account

```mermaid
flowchart TD
    A[Ana signs up] --> B{Add your orders?}
    B -->|yes| C[All orders of this browser are also in her account]
    B -->|no| D[They stay with the guest]
    E[Later: a guest pays] --> F{Does this browser know an account, and is it the same address?}
    F -->|yes| G[The order is also in that account]
    F -->|no| H[It stays with the guest]
```

A browser knows an account when Ana signed up or signed in there.

## 4. The Choices

| | We chose | Because | Weak spot |
| :--- | :--- | :--- | :--- |
| **1** | **We ask about old orders once,** at sign-up. Later orders join automatically | Ana doesn't have to think about it | After a no, the old orders can't join later |
| **2** | **Automatic only in a browser that knows the account.** Any browser is the next increment | Our addresses are made up, and nobody can prove that an address is theirs. Otherwise someone signs up with your address, and gets your tickets | Ana buys on a new phone without signing in: that order stays with the guest |
| **3** | **The email for a new password arrives only in the browser that signed up** | The same reason: with an open inbox, anyone could take over an account | Ana loses her cookies and her password: the account is lost |
| **4** | **A password has at least 15 characters.** After 10 wrong ones, the account waits 15 minutes. The shared demo accounts never wait | [NIST](https://pages.nist.gov/800-63-4/sp800-63b.html) asks for 15 without a second step. Guessing becomes useless | Someone can block Ana's sign-in for 15 minutes on purpose |
| **5** | **A new organiser has only its owner.** Adding staff comes later | One person is enough to sell. The tables allow more | Only our demo organiser shows the role of staff |
| **6** | **A block stops new sales, and existing tickets stay valid** | A customer did nothing wrong | Refunds after a block need step 15 |

**Needed from outside:** nothing. There is no new website, library, account or key.

# Part 2: For the Coder and the Reviewer

## 5. The Contract

These are additions to `apps/backend/schema.graphql`. `extend` is only for this page.

```graphql
extend type User {
  "A demo account that every visitor may use. It can't buy tickets, or change its password."
  isShared: Boolean!
  "Null for everybody except support and admin."
  platformRole: PlatformRole
}

"What someone may do for every organiser."
type PlatformRole @cacheControl(maxAge: 0, scope: PRIVATE) {
  "support or admin."
  roleName: String!
  permissions: [String!]!
}

extend type OrganizerMusicEvent {
  "False: only someone with the link finds it. True for our demo organisers."
  isListed: Boolean!
}

"An account, as support and admin see it."
type PlatformUser @cacheControl(maxAge: 0, scope: PRIVATE) {
  id: ID!
  name: String!
  email: String!
  dateCreated: DateTime!
  isBlocked: Boolean!
  organizer: [PlatformOrganizer!]!
}

"An organiser, as support and admin see it."
type PlatformOrganizer @cacheControl(maxAge: 0, scope: PRIVATE) {
  id: ID!
  name: String!
  dateCreated: DateTime!
  isBlocked: Boolean!
}

type PlatformOrganizerPage @cacheControl(maxAge: 0, scope: PRIVATE) {
  organizers: [PlatformOrganizer!]!
  "Pass it as \"after\" for the next page. Null on the last page."
  nextCursor: String
}

"An order, as support and admin see it."
type PlatformOrder @cacheControl(maxAge: 0, scope: PRIVATE) {
  order: Order!
  "Null when a guest has not tried to pay yet."
  customerEmail: String
  "The account that this order is in, or null."
  account: PlatformUser
}

extend type Query {
  "Needs User.view. Null when no account has exactly this address."
  platformUser(email: String!): PlatformUser
  "Needs Order.view. Null when there is no such order."
  platformOrder(id: ID!): PlatformOrder
  "Needs Organization.view. The newest first."
  platformOrganizers(first: Int! = 20, after: String): PlatformOrganizerPage!
}

input SignUpInput {
  name: String!
  "Made up: only an address that ends in @example.com is accepted."
  email: String!
  "15 to 128 characters."
  passphrase: String!
  "Whether the orders of this guest also go into the account. We ask only here."
  addsGuestOrders: Boolean!
}

input ChangePasswordInput {
  currentPassphrase: String!
  newPassphrase: String!
}

input RequestPasswordResetInput {
  email: String!
}

input ResetPasswordInput {
  "From the link in the email."
  code: String!
  newPassphrase: String!
}

input CreateOrganizerInput {
  name: String!
}

input BlockUserInput {
  userId: ID!
  reason: String!
}

input UnblockUserInput {
  userId: ID!
  reason: String!
}

input BlockOrganizerInput {
  organizerId: ID!
  reason: String!
}

input UnblockOrganizerInput {
  organizerId: ID!
  reason: String!
}

extend input MusicEventInput {
  "Only for an own organiser, 1 to 100 characters. Null: the name of the main act."
  name: String
}

extend type Mutation {
  "Needs a guest session. Refuses with emailTaken or tooManyAttempts."
  signUp(input: SignUpInput!): UserSession!
  "Ends all other sessions of the caller. Refuses with signInFailed, signInBlocked, tooManyAttempts or sharedAccount."
  changePassword(input: ChangePasswordInput!): Boolean!
  "Always true, so it doesn't tell whether the account exists."
  requestPasswordReset(input: RequestPasswordResetInput!): Boolean!
  "Ends all sessions of the account, and starts none. Refuses with linkExpired or tooManyAttempts."
  resetPassword(input: ResetPasswordInput!): Boolean!
  "The caller becomes its owner. Refuses with organizerLimit or sharedAccount."
  createOrganizer(input: CreateOrganizerInput!): Organization!
  "Needs User.block. Blocking twice changes nothing."
  blockUser(input: BlockUserInput!): PlatformUser!
  "Needs User.block."
  unblockUser(input: UnblockUserInput!): PlatformUser!
  "Needs Organization.block. Blocking twice changes nothing."
  blockOrganizer(input: BlockOrganizerInput!): PlatformOrganizer!
  "Needs Organization.block."
  unblockOrganizer(input: UnblockOrganizerInput!): PlatformOrganizer!
}
```

**What changes in the contract that exists:**
- **`email` in `PayOrderInput` and `ResendConfirmationInput` becomes `String`.** A guest must send it. With an account it must be left out, and we use the address of the account. The wrong one of the two is `invalidInput` with the field `email`.
- **Every query and change about orders, and the inbox,** also accepts the session of an own account. A shared account still gets `forbidden`.
- **`DemoAccount.organizer`** is "Stagedoor" for support and admin.

| New code | When |
| :--- | :--- |
| `emailTaken` | Another account has this address, in capitals or not |
| `signInBlocked` | 10 wrong passwords. Also with the right one, until the wait is over |
| `accountBlocked` | The password is right, but an admin blocked the account |
| `sharedAccount` | A demo account can't do this |
| `linkExpired` | The code is wrong, too old or used. The same answer for all three |
| `organizerLimit` | This account has an organiser already |
| `organizerBlocked` | Making, changing, publishing or resuming at a blocked organiser |
| `concertLimit` | An own organiser has 50 concerts that are not over |

## 6. Accounts

### Signing up
In one transaction: save the User and the password, let the guest's browser know the account, add the orders if asked, and start a session of 12 hours, as RFC-004 does.

- **The account is a new User.** We don't turn the guest into the account. Otherwise the guest's old token would open the account without a password.
- **The rules for a password:** 15 to 128 characters, at least 5 different ones, and not the name, the address or a demo password. A mistake is `invalidInput` with its field.
- **A name** has 1 to 60 characters, without line breaks or control characters.
- **The hash goes through the queue of RFC-004,** so many sign-ups can't use up the memory. It is made before the transaction starts.
- **`emailTaken` tells that an address exists.** With made-up addresses this harms nobody. The security review before going online looks at it again.

### Two customers of one order
`Order` gets `accountId`, next to `customerId`.

| Field | Meaning |
| :--- | :--- |
| `customerId` | Who placed it. It never changes |
| `accountId` | The account that it is also in. Empty for an order that an account placed itself |

**Someone may see, pay, let go and resend an order when they are its `customerId` or its `accountId`.** So a guest who pays doesn't lose the page of the order, and Ana sees it too. Every query already goes through `findOrders`, so this rule has one home. The changes that lock an order use the same rule.

**When is `accountId` set?**
1. At sign-up with `addsGuestOrders`: for all orders of this guest.
2. In the transaction that saves a payment attempt: when the guest's browser knows an account, and the address is that of the account. It is never changed after that.

- **With an account, the address is always that of the account.** `saveEmail` changes only a guest, and never an account.
- **The browser knows one account:** the last one that signed up or signed in with its guest token. `signIn` also looks at the guest token, if there is one. A shared account is never remembered.
- **Identity doesn't call Orders,** because Orders calls Identity. `createServer` gives `signUp` a function of Orders, as the worker does with emails.

### The inbox

| Session | It shows |
| :--- | :--- |
| **Guest** | The guest's own emails, as today, and the emails for a new password of accounts that signed up here |
| **Account** | The emails about orders that this account placed. Never one for a new password: someone who finds an open session could then take the account |

For the second kind of email, the recipient is simply the guest: the account keeps `inboxUserId`. A guest session that signs up lasts 90 days from then, and a later hold never makes it shorter.

### Wrong passwords
1. Before the hash is checked, one statement adds 1 to `failedAttempts` of the password, unless it waits. So 100 guesses at the same moment count as 100.
2. The 10th wrong one sets `blockedUntil` to 15 minutes later.
3. The right password sets the count to 0. So does a quiet period of 15 minutes, and a new password.

`changePassword` counts in the same way. Shared accounts don't count. Sessions that are open keep working.

### A new password
- **The code** is random, works once, and for 30 minutes after the email is sent. We store only its hash, in `OneTimeToken`. A newer request ends the older code.
- **At most 3 emails per hour for one account.** After that, the answer is still `true`, and no email is sent.
- **Shared, blocked and unknown accounts** get no email, and the same answer. The email goes out through the worker, so the time of the answer tells nothing.
- **Resetting:** in one transaction, use the code, end the old password, save the new one, and revoke all sessions of the account.
- **The email** has the template `passwordReset`: "Set a new password", the link `/reset-password?code=…`, and "It works for 30 minutes. If you didn't ask for this, do nothing." The code is made when the email is sent, as for the link of an order. Identity writes this email.
- **`Notification.subjectId`** is the ID of the request, a row in `OneTimeToken` that gets its hash when the email is sent. So two requests are two emails.

## 7. An Own Organiser
- **One per account,** and `active` at once. The check of an organiser before it sells (ADR-003) comes later. A name has 2 to 60 characters, by the same rules as that of a person.
- **It can do everything of RFC-004.** Artists, venues and names of ticket types still come from the lists. Only the name of the concert is free. At a demo organiser, `name` is `invalidInput`.
- **Its concerts are not listed.** `Organization.isListed` is true only for our demo organisers. Catalog copies it to the concert when it is made. The list and the search leave out what isn't listed. `musicEvent(id)` finds it, so the link works.
- **They don't disappear after 24 hours,** so `expires` stays empty, and the rule of 15 doesn't count for them. The limit is 50 concerts that are not over.

## 8. Support and Admin
They work for the organisation "Stagedoor", which is of the kind `platform`.

| Permission | Owner | Staff | Support | Admin |
| :--- | :--- | :--- | :--- | :--- |
| `MusicEvent.view` | Own | Own | Every organiser | Every organiser |
| `MusicEvent.edit`, `Offer.pause` | Own | Own | No | No |
| `MusicEvent.publish` | Own | No | No | No |
| `MusicEvent.viewIncome` | Own | No | No | Every organiser |
| `User.view`, `Order.view`, `Organization.view` | No | No | Yes | Yes |
| `User.block`, `Organization.block` | No | No | No | Yes |

- **`findPermissions` adds the platform role** to those at the organiser, and still gives nothing for an organiser that doesn't exist. So support can use `organizerMusicEvents` with every ID.
- **A platform query without the permission** is `forbidden`, and without a session `unauthenticated`.
- **A blocked account:** its sessions stop working at once, and signing in is `accountBlocked`, after the password is checked. An admin can't block themselves or another platform account: `forbidden`.
- **A blocked organiser:** its concerts are gone from the list, the search and the link, and nobody can place an order. Someone who holds tickets can still pay, and tickets stay valid. Its owner can still look, delete a draft and pause. Catalog asks Identity which organisers are blocked. That list is short, and has its own index.
- **A reason** has 5 to 500 characters.

**Where the accounts come from:** `compose.yaml` sets `DEMO_PLATFORM_ACCOUNTS=true`, and then `support@example.com` and `admin@example.com` are among the demo accounts. Without it they don't exist, also when the database had them before: then the backend ends their role when it starts. How the Owner becomes the real admin, with a code from an authenticator app, belongs to going online.

**AuditEntry** saves `Organization.created`, `.blocked` and `.unblocked`, and `User.signedUp`, `.passwordChanged`, `.passwordReset`, `.blocked` and `.unblocked`. It has the reason, and never an address or a password.

## 9. Tables

| Module | Table | What is new |
| :--- | :--- | :--- |
| **Identity** | User | `isShared`; `userStatus`: `active` or `disabled`; `accountUserId` for a guest; `inboxUserId` for an account |
| | Credential | `failedAttempts`, `dateLastFailed`, `blockedUntil` |
| | OneTimeToken | New: `userId`, `purpose` (`resetPassword`), `tokenHash` (empty until the email is sent), `expires`, `dateUsed` |
| | Organization | `dateCreated`; `isListed`; `organizationStatus`: `active` or `suspended` |
| | Role, Permission, RolePermission | `support`, `admin`, and the permissions of section 8 |
| | AuditEntry | `reason`; `organizationId` may be empty; subjects `User` and `Organization` |
| **Catalog** | MusicEvent | `isListed` |
| **Orders** | Order | `accountId`, with an index |
| **Notifications** | Notification | The template `passwordReset` |

**The database refuses:**
- `accountUserId` for an account, and `inboxUserId` for a guest or a shared account
- a second code with the same hash
- a negative `failedAttempts`
- a platform organisation that is listed, and more than one platform organisation

**Rows that exist:** the demo accounts become shared, and the demo organisers and their concerts become listed.

**"One organiser per account"** is guarded by a lock on the row of the user, and not by a rule in the database, because a user can work for several later.

## 10. Examples That Look Real
The demo data gets one own organiser, "Ana Live" of Ana Jansen, with a draft, a concert on sale and a concert that is almost sold out. It also gets one blocked organiser and one blocked account, so support and admin have something to look at. Nobody can sign in to these: they have no password. As before, this reaches only an empty database.

The Bruno folder "Accounts and roles" follows the example of section 1 from start to end, with these names and with an address that is new in every run.

## 11. What the Screens Need (built later)

| Screen | From the API |
| :--- | :--- |
| Sign up, with the question about orders only when there are some | `orders` of the guest, `signUp` |
| Sign in, "Forgot your password?", set a new password | `signIn`, `requestPasswordReset`, `resetPassword` |
| My account, "Start selling tickets" | `currentUser`, `changePassword`, `createOrganizer` |
| My orders, paying without an address field | `orders`, `payOrder` |
| Platform: find an account or an order, all organisers, block | `platformUser`, `platformOrder`, `platformOrganizers`, `blockUser`, `blockOrganizer` |

**The cookies stay two.** When an own account is signed in, all pages send its token. For a shared account, pages outside the dashboard still send the token of the guest. `isShared` tells the web app which one it is. The web app keeps the guest token next to it, and sends that one to `signIn`, `signUp` and the inbox for a new password.

**The page `/reset-password`** takes the code out of the address at once, as the link of an order does (RFC-003).

## 12. How We Test It
We need no new type of test. The coder writes the tests, and the reviewer looks at the result, because this is about sign-in and permissions.

| Risk | Test | Level |
| :--- | :--- | :--- |
| Someone sees or changes the order of someone else | Every query and change about orders, for the guest, the account, another guest, another account, a shared account and nobody | API |
| An order goes into the wrong account | Another address in a known browser. The right address in an unknown browser. After a "no" | API |
| The guest token opens the account | After signing up and signing in, use the guest token for everything of the account | API |
| Guessing a password | 100 wrong ones at once: at most 10 are checked. The right one while it waits, and after 15 minutes. The demo accounts never wait | API |
| Someone takes over an account through the email | The email isn't in the inbox of another guest or of the account's own session. The code twice, after 30 minutes, and after a newer one | API |
| An old session works after a new password or a block | Every session of that account | API |
| Someone learns which accounts exist from a reset | The same answer for a known, unknown, shared and blocked address | API |
| A role can do too much | Every permission of section 8 for every role, at the own and at another organiser | API |
| A concert that isn't listed is found | The list, every kind of search, and the link | API |
| A blocked organiser still sells | Hold, publish and resume after the block. Pay a hold from before it | API |
| Free text breaks something | A name with HTML, a line break, and 100 emoji, in the API and in an email | Code |
| Two sign-ups with one address, or two organisers at once | Both at the same moment: one succeeds | API |
| A password, a code or an address ends up in a log | Read the logs of all of the above | API |
| Everything together | The example of section 1, and a block by an admin | Requests |

## 13. How We Build It
**One pull request,** which ticks step 14, with a commit per part:

1. Orders and the inbox accept an account, and `accountId`
2. Sign up, the limit on wrong passwords, and a new password
3. An own organiser, and concerts that are not listed
4. Support and admin
5. The demo data and the Bruno folder

## 14. Not in This Step

| Not now | When, and how it fits |
| :--- | :--- |
| **Orders from any browser join the account** | When an address can be proven. It then sets the same `accountId` |
| **Adding staff to an own organiser** | Later. `OrganizationInvitation` in the [complete design](../research/complete-data-model.md) is for this |
| **A companion who pays for their own ticket** | Later. `PaymentShare` is for this |
| **Another address, or deleting an account** | Later, before real people use it |
| **Cleaning up accounts that nobody uses, and a limit on requests per visitor** | Going online |
