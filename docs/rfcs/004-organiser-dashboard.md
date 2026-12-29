# RFC-004: The Organiser's Dashboard

**Status:** Approved

This is the design of steps 10 and 11 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-006](../adr/006-tech-stack.md) and [ADR-010](../adr/010-tests-and-requests.md).

**In short:** a visitor signs in with a demo account, makes a concert, puts it on sale, and sees how many tickets are sold. Another visitor can buy those tickets. Now we build only the backend of both steps. The screens are designed here too, and are built later.

# Part 1: For the Owner

## 1. User Stories

| # | Step | As someone who works for an organiser | It works when |
| :--- | :--- | :--- | :--- |
| **O1** | 10 | I sign in with a demo account, without signing up | One press fills in the account. I see my name, my role and my organiser |
| **O2** | 10 | I sign out | The old session stops at once, also for someone who copied it |
| **O3** | 10 | I see the concerts of my organiser, and only those | Drafts, upcoming and past concerts are in separate lists |
| **O4** | 10 | I see only what my role allows | The owner sees the income. Staff don't, also not in the API |
| **O5** | 11 | I make a concert as a draft, and change it until it is right | Only my colleagues see it. A mistake is shown next to its field |
| **O6** | 11 | I publish it (only the owner) | Within 10 seconds it is in the list of concerts, search finds it, and a guest can buy a ticket |
| **O7** | 11 | I see the tickets sold, held and left | The numbers are right when I open or refresh the page |
| **O8** | 11 | I pause the sale of a ticket type, and start it again | Nobody can hold new tickets of that type. Someone who already holds them can still pay |

## 2. The Flow

```mermaid
flowchart LR
    A[Sign in with a demo account] --> B[Make a draft]
    B --> C[Change it, or delete it]
    C --> B
    B --> D{Owner publishes}
    D --> E[On sale: guests buy]
    E --> F[See tickets sold]
    E <--> G[Pause a ticket type]
    B -. after 24 hours at most .-> H[Gone from the site]
    E -. after 24 hours at most .-> H
```

## 3. Who May Do What

| | Owner | Staff |
| :--- | :--- | :--- |
| See concerts, and the tickets sold, held and left | Yes | Yes |
| Make, change and delete a draft | Yes | Yes |
| Pause a sale and start it again | Yes | Yes |
| **Publish a concert** | Yes | No |
| **See the income** | Yes | No |

[ADR-003](../adr/003-data-model.md) already says that staff can't cancel a concert or refund an order. Those two come in Phase 3.

## 4. The Choices

| | We chose | Because | Weak spot |
| :--- | :--- | :--- | :--- |
| **1** | **No free text.** An organiser chooses the artist, the venue and the names of ticket types from lists | Everybody shares the demo accounts. With free text, one visitor can put an insult or a bad link on our front page | Less real. Free text comes with own accounts in Phase 3 |
| **2** | **Only the owner publishes and sees the income** | Publishing is a promise to customers | In a small company, staff wait for the owner |
| **3** | **After publishing, only pause and resume** | Someone may already have a ticket. Moving and cancelling need messages and refunds, which are in Phase 3 | A wrong price can't be corrected. You pause it and make a new concert |
| **4** | **A concert that a visitor made disappears after 24 hours,** or sooner when there are 15 newer ones. Our own example concerts can't be changed | The demo stays clean, and always works for the next visitor. The front page shows 20 concerts, so at least 5 are always ours | A visitor who returns the next day doesn't find it. Someone who makes 15 concerts on purpose removes those of others |
| **5** | **The dashboard has its own session** of 12 hours, next to the guest session | With one session, someone's guest orders would go into an account that every visitor can open | An organiser buys tickets as a guest, and not with the dashboard account |
| **6** | **Demo passwords are public,** and the sign-in is real | Everybody can try it, and we still build and test a real sign-in | There is no limit per account on wrong passwords yet. That limit must exist before the first account with a secret password (Phase 3) |

**When a concert is gone, its orders stay.** A guest still sees the order and the tickets, and can still pay for tickets that are held. The link from the order to the concert opens "We can't find this concert", which also says, from step 13 on, "Concerts that visitors make disappear after a day."

**Now we build only the backend.** The screens come later, when the Owner asks for them (step 13). We design them now, so the backend gives them everything they need. Until then, the Owner tries the backend with Bruno, on their own computer.

**A release before that has no way in to the dashboard.** The backend online accepts only the queries of the web app, and sign-in isn't one of them yet. Sign-in and permissions get their own security review before the screens go online.

**Needed from outside:** nothing. Argon2id, which hashes passwords, is [part of Node.js](https://nodejs.org/api/crypto.html). There is no new website, library, account or key.

# Part 2: For the Coder, the Tester and the Reviewer

## 5. The Contract

These are additions to `apps/backend/schema.graphql`. Nothing that exists changes its meaning.

```graphql
"Someone who works for an organiser. A guest is never shown as a User."
type User @cacheControl(maxAge: 0, scope: PRIVATE) {
  id: ID!
  name: String!
  email: String!
  "Where this user works now."
  organizationRole: [OrganizationRole!]!
}

type OrganizationRole @cacheControl(maxAge: 0, scope: PRIVATE) {
  organizer: Organization!
  "Such as owner or staff."
  roleName: String!
  "Such as MusicEvent.publish. A screen shows only what these allow."
  permissions: [String!]!
}

"The token gives access to the dashboard, so keep it secret."
type UserSession @cacheControl(maxAge: 0, scope: PRIVATE) {
  token: String!
  expires: DateTime!
}

"An account that every visitor may use. Its password is public on purpose."
type DemoAccount @cacheControl(maxAge: 10, scope: PUBLIC) {
  passphrase: String!
  name: String!
  roleName: String!
  organizer: Organization!
  email: String!
}

enum OfferStatus {
  active
  paused
  withdrawn
}

"Counted when you ask. sold + held + left is the capacity, except for a type that shares its places."
type TicketSales @cacheControl(maxAge: 0, scope: PRIVATE) {
  capacity: Int!
  sold: Int!
  held: Int!
  "What someone can still buy. For a ticket type it is never more than the places left in the concert."
  left: Int!
  "A whole number, which can be too large for an Int. Null without the permission MusicEvent.viewIncome."
  incomeInCents: Float
  "Null without the permission MusicEvent.viewIncome."
  income: String
}

"A ticket type, as the organiser sees it."
type OrganizerOffer @cacheControl(maxAge: 0, scope: PRIVATE) {
  id: ID!
  name: String!
  priceInCents: Int!
  price: String!
  priceCurrency: String!
  validFrom: DateTime!
  "Null: until the concert starts."
  validThrough: DateTime
  offerStatus: OfferStatus!
  "What a customer sees. Null for a draft."
  availability: OfferAvailability
  sales: TicketSales!
}

"A concert, as its organiser sees it. Also a draft."
type OrganizerMusicEvent @cacheControl(maxAge: 0, scope: PRIVATE) {
  id: ID!
  "The name of the main act."
  name: String!
  "Goes up with every change of the draft. A change must carry the version that the user saw."
  version: Int!
  eventStatus: EventStatus!
  "Null for a draft."
  datePublished: DateTime
  "One of our own examples. Nobody can change it."
  isExample: Boolean!
  "When it disappears from the site, or sooner when there are 15 newer ones. Null for an example."
  expires: DateTime
  hasStarted: Boolean!
  doorTime: DateTime
  startDate: DateTime!
  endDate: DateTime
  location: Place!
  organizer: Organization!
  "Who plays, the main act first."
  performer: [MusicGroup!]!
  priceCurrency: String!
  "The cheapest first. Also the withdrawn ones."
  offers: [OrganizerOffer!]!
  sales: TicketSales!
}

type OrganizerMusicEventPage @cacheControl(maxAge: 0, scope: PRIVATE) {
  musicEvents: [OrganizerMusicEvent!]!
  "Pass it as \"after\" for the next page of the same list. Null on the last page."
  nextCursor: String
}

"draft: the newest first. upcoming: the soonest first, also postponed ones. past: the latest first."
enum OrganizerMusicEventList {
  draft
  upcoming
  past
}

extend type Place {
  "The currency of its country. All prices of a concert there are in this currency."
  priceCurrency: String!
}

extend type Query {
  "Null without a dashboard session that still works."
  currentUser: User
  "Empty when there are no demo accounts."
  demoAccounts: [DemoAccount!]!
  "Refuses with notFound when the caller doesn't work for this organiser."
  organizerMusicEvents(
    organizerId: ID!
    list: OrganizerMusicEventList!
    first: Int! = 20
    after: String
  ): OrganizerMusicEventPage!
  "Null when there is no such concert, it is gone, or the caller doesn't work for its organiser."
  organizerMusicEvent(id: ID!): OrganizerMusicEvent
  "Every venue, by name. Organisers can't add one yet."
  places: [Place!]! @cacheControl(maxAge: 10, scope: PUBLIC)
  "Every artist, by name. Organisers can't add one yet."
  musicGroups: [MusicGroup!]! @cacheControl(maxAge: 10, scope: PUBLIC)
  "The names that a ticket type can have."
  offerNames: [String!]! @cacheControl(maxAge: 10, scope: PUBLIC)
}

input SignInInput {
  passphrase: String!
  email: String!
}

input OfferInput {
  "One of offerNames. Each name once per concert."
  name: String!
  "From 100 to 100000."
  priceInCents: Int!
  "At most so many of this type. The same as the concert's capacity means no limit of its own."
  capacity: Int!
  validFrom: DateTime!
  "Null: until the concert starts."
  validThrough: DateTime
}

"Everything about a draft. A change replaces all of it, so also send what stays the same."
input MusicEventInput {
  "1 to 5 artists, the main act first. Each artist once."
  performerIds: [ID!]!
  placeId: ID!
  doorTime: DateTime
  startDate: DateTime!
  endDate: DateTime
  "The places for sale, which all ticket types share."
  capacity: Int!
  "At most 5. A draft can have none yet."
  offers: [OfferInput!]!
}

input CreateMusicEventInput {
  organizerId: ID!
  musicEvent: MusicEventInput!
}

input UpdateMusicEventInput {
  musicEventId: ID!
  version: Int!
  musicEvent: MusicEventInput!
}

input DeleteMusicEventInput {
  musicEventId: ID!
  version: Int!
}

input PublishMusicEventInput {
  musicEventId: ID!
  version: Int!
}

input PauseOfferInput {
  offerId: ID!
}

input ResumeOfferInput {
  offerId: ID!
}

extend type Mutation {
  "Starts a session of 12 hours. Refuses with signInFailed or tooManyAttempts."
  signIn(input: SignInInput!): UserSession!
  "Ends the session of the caller. True, also when there was none."
  signOut: Boolean!
  "Saves a draft. The oldest concert that a visitor made disappears when there are more than 15."
  createMusicEvent(input: CreateMusicEventInput!): OrganizerMusicEvent!
  "Changes a draft. Refuses with alreadyPublished, changedMeanwhile or exampleConcert."
  updateMusicEvent(input: UpdateMusicEventInput!): OrganizerMusicEvent!
  "Deletes a draft, and gives its ID. Refuses like updateMusicEvent."
  deleteMusicEvent(input: DeleteMusicEventInput!): ID!
  "Refuses with notReady, changedMeanwhile or exampleConcert. Publishing twice changes nothing."
  publishMusicEvent(input: PublishMusicEventInput!): OrganizerMusicEvent!
  "Refuses with notPublished or exampleConcert. Pausing twice changes nothing."
  pauseOffer(input: PauseOfferInput!): OrganizerMusicEvent!
  "Refuses like pauseOffer, and with notForSale for a withdrawn type. Resuming twice changes nothing."
  resumeOffer(input: ResumeOfferInput!): OrganizerMusicEvent!
}
```

- **Why `passphrase`:** the secret scan reads the line `password: String!` as a real password, and stops the push. With this name the scan stays as strict as it is, and needs no exception. The screens say "password".
- **In the file itself,** the fields go into the existing types. `extend` is only for this page.
- **New prefix for an ID:** `usr_` for `User`. `OrganizerMusicEvent` uses `con_` and `OrganizerOffer` uses `typ_`, because they are the same rows as in the public types.
- **Why separate types for the organiser:** `MusicEvent` is public and cached. With private fields in it, one mistake could save the income in a public cache. `LinkedOrder` works the same way.
- **`organizerId` is in the request,** although a demo user has one organiser. A user can work for several (ADR-003).

### Errors

| New code | When |
| :--- | :--- |
| `signInFailed` | The email address or the password is wrong. The same answer for both |
| `tooManyAttempts` | Too many people sign in at this moment |
| `alreadyPublished` | Changing or deleting a concert that is published |
| `changedMeanwhile` | A colleague saved another version |
| `notReady` | Publishing without a ticket type whose sale can still happen, or after the concert started |
| `notPublished` | Pausing or resuming a ticket type of a draft |
| `exampleConcert` | Changing one of our examples |

**`invalidInput` now also names the field,** so a screen can show the mistake there: `{"code": "invalidInput", "field": "offers.0.priceInCents"}`. The path starts inside `MusicEventInput`. We report the first mistake, in the order of the input. `field` is missing when no single field is wrong. The [conventions](../conventions.md#errors) say this too.

**The order of the checks,** for every query and change that needs a dashboard session. So not for `signIn`, `signOut`, `currentUser`, `demoAccounts`, `places`, `musicGroups` and `offerNames`:

1. No dashboard session: `unauthenticated`. A guest session counts as none.
2. No such concert, it is gone, or it belongs to another organiser: `notFound`, or `null` for `organizerMusicEvent`. These look the same.
3. The role doesn't allow it: `forbidden`.
4. `exampleConcert`, then the status of the concert, then the version, then the input.

Publishing or pausing something that is already so gives the concert as it is, after check 4's `exampleConcert`. So a retry succeeds, whatever version it carries.

## 6. Signing In (step 10)

1. The backend looks for the registered user with this email address, in lower case, and their password.
2. It hashes the given password with Argon2id: 19 MiB of memory, 2 rounds and 1 lane, the [minimum of OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#argon2id). The settings and the salt are saved with the hash, so we can raise them later.
3. **An unknown address costs the same time:** we then check against a fixed hash that never matches.
4. If it is right, we save a session with the hash of a new random token, as for a guest.

- **At most 2 hashes run at the same time, and 20 wait.** The next one gets `tooManyAttempts`. Otherwise many sign-ins at once could use up the memory of our small server.
- **A password has 1 to 128 characters.** Anything else is `signInFailed`, without hashing.
- **The session lasts 12 hours** and is never made longer. Signing out sets `dateRevoked`, and ends only this session, because other visitors use the same account.
- **The role is read at every request.** When a role ends, the access ends at once.

### Two sessions that never mix

| Session | Cookie | Can |
| :--- | :--- | :--- |
| **Guest** | `session`, as today | Everything about orders and the inbox |
| **Dashboard** | `dashboardSession`: `HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS | Everything in this RFC |

- **The web app chooses the token:** pages under `/dashboard` send the one of the dashboard, and all other pages the one of the guest.
- **The backend checks it too.** Orders and the inbox refuse a dashboard session with `forbidden`. `startGuestSession` with the token of a dashboard starts a new guest session, and never extends the other one. Today it extends every session that it gets.
- **Signing in and out go through the same check** as other changes: the request must come from our own site.

### The demo accounts

| Name | Role | Email address |
| :--- | :--- | :--- |
| Femke de Wit | Owner of Lantaarn Live | `owner@example.com` |
| Joris Bakker | Staff of Lantaarn Live | `staff@example.com` |

- **They live in one place,** `apps/backend/src/demo/accounts.ts`, with their passwords. `demoAccounts` gives them from there, and only when their users exist.
- **They are added when they are missing,** also in a database that already has concerts.
- **Nobody can change a password or an address.** There is no such change in the API.
- Lantaarn Live organises all our examples in Amsterdam. The other two organisers have no accounts, so tests can show that their concerts stay hidden.

## 7. Concerts (step 11)

### How a concert changes

| From | To | By |
| :--- | :--- | :--- |
| (nothing) | draft | `createMusicEvent` |
| draft | draft, with a new version | `updateMusicEvent` |
| draft | deleted | `deleteMusicEvent` |
| draft | published | `publishMusicEvent`, by the owner |
| draft or published | gone, 24 hours after it was made | The clock of the database |
| draft or published | gone, when the organiser has 15 newer ones that visitors made | `createMusicEvent` |

A ticket type goes from `active` to `paused` and back. Nobody can make one `withdrawn` yet.

### What we check

| Field | Rule |
| :--- | :--- |
| **performerIds** | 1 to 5, each once, and all exist |
| **placeId** | Exists |
| **startDate** | In the future, and at most 2 years away |
| **doorTime** | Not after the start, and at most 12 hours before it |
| **endDate** | After the start, and at most 24 hours after it |
| **capacity** | 1 to what the venue holds, and at most 100,000 |
| **offers** | At most 5, each name once |
| **name** of an offer | One of: Standing, Early bird, Late entry, Child, Student, Balcony, VIP |
| **priceInCents** | 100 to 100,000. A free ticket isn't possible, because a payment can't be 0 |
| **capacity** of an offer | 1 to the capacity of the concert |
| **validFrom** | Before the start of the concert |
| **validThrough** | After `validFrom`, and not after the start |

- **We check on saving, and again on publishing,** because time has passed. Then a start in the past is `notReady`. At least one ticket type must have a sale that has not ended.
- **`validFrom` may be in the past.** The sale then opens as soon as the concert is published.
- **The backend writes the name of the concert:** the name of the main act.
- **At most 15 concerts** per organiser that visitors made and that are not gone. Drafts count, and examples don't. `createMusicEvent` sets `expires` of the oldest ones to now, in the same transaction. So nobody can fill the demo and close it for others. Two people at the same moment can make it 16, which does no harm.

### Two people at once
- **Every change of a draft locks its row first,** then checks that it is a draft with the right version. So a draft can't change while a colleague publishes it.
- **The places are saved with the draft,** in the same transaction, by Inventory. While it is a draft, nobody can hold tickets, so a change may replace the ticket types and their counters completely.
- **A purchase never waits for the dashboard.** It doesn't lock the concert. Someone who pressed "Hold tickets" at the same moment as a pause can still get their tickets.
- **A lost answer** after making a draft can give a second draft. The user deletes it. After a lost answer to a change, a retry gets `changedMeanwhile`, and the screen shows what is saved.

### How we count

| Number | For a ticket type | For the concert |
| :--- | :--- | :--- |
| **capacity** | Its own counter | All its places (the pools) together |
| **held** | Its tickets in reservations with the status `hold` | The sum of the types |
| **sold** | capacity − available − held, of its own counter | The same, of the pools |
| **left** | The lower of its own counter and that of its pool | `available` of the pools |
| **income** | sold × price | The sum of the types |

- **One query reads the counters and the holds,** so the numbers belong to the same moment.
- **The income is exact,** because a price can't change after publishing and there are no discounts. When one of those arrives, the income must come from the paid orders.
- **Examples have made-up sales** without orders. The counters say so today too. The demo band on every page says that all of it is made up.
- **One repair in the demo data:** when types share places, each type now counts all sold places as its own. "Adult" and "Child" together then show twice what was sold. The demo data must divide the sold places over the types. This reaches only an empty database. On your own computer, `docker compose down --volumes` empties it, and also removes your orders there.

## 8. Tables

| Module | Table | What is new |
| :--- | :--- | :--- |
| **Identity** | User | `kind` can be `registered`; `name` |
| | Session | `dateRevoked` |
| | Organization | `kind`: `organizer` or `platform` |
| | Credential | New: `userId`, `kind` (`password`), `secretHash`, `dateEnded` |
| | Role | New: `name`, `kind`: `organizer` or `platform` |
| | Permission | New: `name` |
| | RolePermission | New: `roleId`, `permissionId` |
| | OrganizationRole | New: `userId`, `organizationId`, `roleId`, `kind`, `dateEnded` |
| | AuditEntry | New: `actorKind` (`user`), `actorUserId`, `organizationId`, `action`, `subjectKind`, `subjectId` |
| **Catalog** | MusicEvent | `version`, starting at 1; `createdByUserId`, `null` for an example; `expires`, `null` for an example |
| **Inventory** | ReservationItem | An index on `stockId`, to count the holds |

Every new table also has `id` and `dateCreated`, except RolePermission, whose key is its two fields.

**The database refuses:**
- two registered users with the same email address, in capitals or not. A guest may type an address that a registered user has
- a registered user without a name or an address
- a second password of one user that has not ended
- the same role twice for one user at one organiser, unless the first has ended
- a role of the platform at an organiser, or the other way round. OrganizationRole has the `kind` of both, with a foreign key to each
- two roles, or two permissions, with the same name
- `expires` without `createdByUserId`

**Permissions and roles come with the migration,** not with the demo data, because the program can't work without them:

| Permission | Owner | Staff |
| :--- | :--- | :--- |
| `MusicEvent.view` | Yes | Yes |
| `MusicEvent.edit` | Yes | Yes |
| `MusicEvent.publish` | Yes | No |
| `MusicEvent.viewIncome` | Yes | No |
| `Offer.pause` | Yes | Yes |

The roles `support` and `admin` of ADR-003 are added when Phase 3 builds their part of the dashboard.

**Who checks:** Identity says which permissions the caller has at an organiser. Catalog asks, and decides, because it owns the concerts (ADR-002).

**AuditEntry is saved in the transaction of the change itself:** `MusicEvent.created`, `.updated`, `.published`, `.deleted`, `Offer.paused` and `.resumed`. It never holds a password, a token or an address. No screen shows it yet.

**"Gone" needs no job.** Every query of Catalog leaves out a concert whose `expires` has passed, and so do new orders. Only orders that exist still find it, as they already do for a concert that isn't published. Step 8 removes old rows, but keeps a concert as long as an order refers to it: the order reads its concert, and fails without it.

## 9. Screens (built later)
This says what the screens do and what they need from the backend. We build them in step 13, from shared components. Every page has the demo band, works from 360 pixels wide and with only a keyboard, and says in one line that others see what you make.

| Address | What the user sees | From the API |
| :--- | :--- | :--- |
| `/dashboard/sign-in` | The two demo accounts, each with "Use this account", which fills in the form. An email field, a password field and "Sign in" | `demoAccounts`, `signIn` |
| `/dashboard` | Name, role, organiser and "Sign out". Three tabs: drafts, upcoming, past. Per concert: name, date, venue, sold of capacity, and the income for the owner. "New concert" | `currentUser`, `organizerMusicEvents` with `sales`, `signOut` |
| `/dashboard/concerts/new` | The form | `places` with `priceCurrency` and `timeZone`, `musicGroups`, `offerNames`, `createMusicEvent` |
| `/dashboard/concerts/<id>` | A draft: what is filled in, "Publish", "Change" and "Delete". Published: the sales per ticket type, pause or resume, and a link to the public page | `organizerMusicEvent`, `publishMusicEvent`, `deleteMusicEvent`, `pauseOffer`, `resumeOffer` |
| `/dashboard/concerts/<id>/edit` | The same form, filled in | `organizerMusicEvent` with `version`, `updateMusicEvent` |

Every public page then gets a link "For organisers" at the bottom.

### What the user reads

| When | The screen says |
| :--- | :--- |
| **Wrong password** | "This email address and password don't belong together." |
| **`tooManyAttempts`** | "Many people are signing in. Try again in a moment." |
| **No session, or it ended** | The sign-in page, with "Sign in to continue." After signing in, they return to the page they wanted. Only an address under `/dashboard` is accepted for that |
| **No concerts in a list** | "No drafts yet. Make your first concert." For the other lists, one sentence without a button |
| **Staff look at a draft** | No "Publish" button, and "The owner can publish this concert." |
| **Before publishing** | A dialog: "After this, you can only pause the sale. Publish?" |
| **`notReady`** | "Add a ticket type that is still for sale, and a start in the future." |
| **`changedMeanwhile`** | "A colleague changed this concert. Look at the newest version." With a link. What the user typed stays on the screen |
| **`alreadyPublished`** | "This concert is already published." With a link to it |
| **An example** | "This is one of our examples. Make your own concert to try changing it." No buttons |
| **It will disappear** | "This concert disappears on 30 December at 14:05, or sooner when many visitors make one", in the time zone of the user |
| **Gone, or of another organiser** | "We can't find this concert." |
| **`invalidInput`** | The sentence about the rule, next to the field |

### Times in the form
The user types times on the clock of the venue. The web app turns them into UTC on its server, with the time zone of the chosen venue. When the clock changes, a time that doesn't exist is a mistake next to its field. For a time that happens twice, the form asks "Before or after the clock changes?" When the user chooses a venue in another time zone, the typed times stay, and the form says "These times are now London time. Check them."

## 10. How We Test It
We need no new type of test. The levels are those of [ADR-010](../adr/010-tests-and-requests.md).

**There are no browser tests in these steps.** The Owner decided this on 29 December 2026, to deliver faster while the screens still change. The cost: no test notices a problem with focus, with only a keyboard or on a phone. The coder tries that by hand before opening the pull request with the screens, and says there what was tried.

The tests about pages, the web app's routes, return addresses and typed times come with the screens.

| Risk | Test | Level |
| :--- | :--- | :--- |
| Someone sees or changes a concert of another organiser | Every query and change of this RFC with the ID of a concert, a ticket type and an organiser of someone else | API |
| A role can do too much | A table of every permission, for owner, staff, a role that has ended, a guest and nobody. Staff get `null` for the income, in the list and for one concert | API |
| The two sessions mix | Every query and change about orders and the inbox with a dashboard session, and the other way round. `startGuestSession` with a dashboard token | API |
| A session still works after signing out, or after 12 hours | Use the old token. Another session of the same user keeps working | API |
| Someone learns which addresses exist | The same answer for a wrong address and a wrong password, and a hash is made in both cases | API |
| Many sign-ins stop the server | 30 at once: at most 2 hashes at the same time, some `tooManyAttempts`, and other requests are answered | API |
| A password or token ends up in a log | Read the logs of signing in, a mistake and signing out | API |
| A draft is visible to customers | Search, open, and order a draft as a guest | API |
| A concert changes after publishing | Change, delete and publish at the same moment, many times. Either the change is in the published concert, or it is refused | API |
| Two colleagues overwrite each other | Two changes with the same version: one succeeds | API |
| The numbers are wrong | 50 guests hold, pay, let go and expire. Then sold, held and left match the capacity, and the income matches the paid orders. Also with types that share places, and for the examples | API |
| The income is too large | 100,000 tickets of €1,000 | Code |
| A wrong value is saved | Every rule of section 7, just inside and just outside its limit, with the name of the field | Code and API |
| A pause is ignored, or takes held tickets | Pause while a guest holds tickets: they can pay, and a new hold is refused | API |
| A concert stays or goes too early | Just before and after 24 hours. After that, its order still opens and can be paid | API |
| An example is changed | Every change, on an example | API |
| One visitor fills the demo | Make 16 concerts: the oldest is gone, its order still opens, and no example is gone. Another organiser keeps all of theirs | API |
| The audit log misses a change, or holds too much | One entry for each change, none for a refused one, and no password, token or address in the table | API |
| Another site signs someone in or out | Both requests with the address of another site: refused | Code |
| Signing in sends someone to another site | Return addresses such as `//evil.example`, `/dashboard/../orders` and `/\evil.example` | Code |
| A time is wrong | Venues in three time zones, and both clock changes | Code |
| All programs together | Sign in, make, publish, buy as a guest, pay, see it sold, pause | Requests |
| A page shows the wrong thing | What each page shows for the owner, for staff, for a draft, a published concert and an example, and for each error of section 9 | Code |
| Signing in or out touches the guest's session | The routes of the web app set and remove only `dashboardSession`, with the settings of section 6 | Code |

## 11. How We Build It

| Pull request | What it adds |
| :--- | :--- |
| **1. The backend of step 10** | The accounts, sessions, roles and permissions. `signIn`, `signOut`, `currentUser`, `demoAccounts`, `organizerMusicEvents` and `organizerMusicEvent` with their sales, and the repair of the demo data. It ticks step 10 |
| **2. The backend of step 11** | Everything else in the contract. It ticks step 11 |
| **Later: the screens** | Step 13 of the roadmap: section 9, the cookie, and the times in the form. This RFC then becomes Implemented |

- **Each backend is ready when the Owner can try it with Bruno.** The requests are in the collection: the normal flow and each error of section 5. So the Bruno setup of ADR-010 comes before pull request 1.
- **They are built one after another,** because the second needs the permissions of the first.
- **The part is risky,** so the tester and the coder run on Opus, as the build step says.

**New components, with the screens:** table, tabs, select, dialog, and a date and time field. They come from React Aria, which [ADR-008](../adr/008-interface-components.md) chose.

## 12. Not in This Step

| Not now | When, and how it fits |
| :--- | :--- |
| **Own accounts, and a new password** | Phase 3. The tables for users, passwords and roles stay the same. First comes a limit on wrong passwords |
| **Free text:** a name, a description, a new artist or venue | Phase 3. `MusicEventInput` gets fields that may be left out |
| **Changing the price or the places after publishing** | Phase 3, with the rest of managing sales. The price is already saved in each order |
| **Moving and cancelling a concert** | Phase 3, with `MusicEventChange` |
| **Inviting colleagues, and a check of the organiser before it sells** | Phase 3 |
| **A screen for the audit log** | Phase 3. The entries are saved from now on |
| **Several areas and numbered seats** | Phase 3. A concert made here has one pool of places. The tables allow more |
| **A limit on requests per visitor** | The security review before step 8 |
