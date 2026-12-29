# Conventions: How We Name, Store and Write Things

> Merging this page means the Owner agrees with every line in it.

**One thing has one name, spelled the same everywhere:** in the design, the database, the API and the code. When two spellings are possible, the more readable one wins.

The tables and fields below are examples. Which ones exist is decided in the ADR about the data model.

## 1. Names

**Where a name comes from:** [schema.org](https://schema.org/), a shared vocabulary for things such as events, offers and orders. We choose our own name only when schema.org has none, or means something else. Texts and screens use everyday words, such as concert, organiser and hold.

| What | Rule | Example |
| :--- | :--- | :--- |
| **Table** | PascalCase, singular | `MusicEvent`, `Order` |
| **Table with details of another** | The full name of the main table comes first | `OrderItem`, `MusicEventPerformer` |
| **Field** | camelCase, in tables, the API and code alike | `orderNumber` |
| **ID** | A table's own ID is `id` | `id` |
| **Reference** | The schema.org property, or else the table's name, plus `Id` | `organizerId`, `musicEventId` |
| **Boolean** | Starts with `is` or `has`, and never says "not" | `isRefundable` |
| **Number with a unit** | Ends with the unit | `priceInCents`, `durationInSeconds` |
| **Status field** | What it describes, plus `Status` | `orderStatus`, `ticketStatus` |
| **Status, or another value from a fixed list** | One or two plain words in camelCase | `paid`, `paymentDue` |
| **Permission** | The table, a dot, and what someone may do | `MusicEvent.cancel` |
| **Something that happened** | The table, a dot, and a past tense | `MusicEvent.cancelled` |
| **Setting of a program** | Capitals with underscores, as is usual for environment variables | `DATABASE_URL` |

- **A status leaves out the prefix that schema.org uses.** `orderStatus: "cancelled"` is easier to read than `orderStatus: "OrderCancelled"`. Where schema.org has the status, we use its word. A public page for search engines adds the prefix again.
- **Spelling follows schema.org:** `Organization` with a z, and `cancelled` with two l's.
- **"Event" alone is unclear,** because it can be a concert or something that happened. So a concert is always `MusicEvent` in a name. `eventStatus` is an exception, because it is a schema.org name.
- **No abbreviations,** except `id`, `url` and other ones that everybody knows. The prefix of an ID is short on purpose (see [Values](#3-values)).

**The cost of one spelling:** some databases, such as PostgreSQL, turn a name into lower case unless it has quotes. So SQL that we write by hand needs them: `select "startDate" from "MusicEvent"`. `Order` and `User` need quotes in any case, because those words mean something in SQL.

## 2. Time

### Which kind of time is it?

| Kind | Example | How we store it |
| :--- | :--- | :--- |
| **A moment** | An order was paid, a hold expires | In UTC |
| **A planned time at a place** | Doors open at 19:00 in Amsterdam | In UTC, and the venue has a `timeZone` |
| **A date without a time** | A day in a sales report | As a date, such as `2027-07-10`. It is never turned into a moment at midnight |

**UTC** is the world's reference time, without summer time. A **time zone** is a name from the IANA list, such as `Europe/Amsterdam`. We never store `CET` or `+01:00`, because those don't know when summer time starts.

### Rules

1. **Only UTC inside.** The servers, the database and the logs all run in UTC. The database uses a type that stores a moment, never one that stores a time without a zone.
2. **Only UTC in the API,** in the format of [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339): `2027-07-10T18:00:00Z`. A time without a zone is refused, because its meaning depends on the computer that reads it.
3. **We convert in one place in the code,** when showing a time or reading one that someone typed. The conversion always names the time zone, and never uses the one the computer happens to have.
4. **A concert is shown in the time zone of its venue,** wherever the visitor is. Someone in New York also sees 20:00 for a concert in Amsterdam. If the visitor is in another time zone, we add "Amsterdam time".
5. **Something the visitor did is shown in their own time zone,** such as when they placed an order.
6. **A day in a sales report is a day at the venue.** A ticket sold at 00:30 in Amsterdam counts for that day, although it is still the day before in UTC.
7. **When the clock changes, we ask.** On 28 March 2027, 02:30 doesn't exist in Amsterdam, so we refuse it. On 31 October 2027 it happens twice, so the organiser chooses which one.
8. **When a concert moves to a venue in another time zone,** the organiser confirms its times again.
9. **One clock decides.** Whether a hold has expired is decided by the database's clock, because two servers can differ a little.
10. **Code never asks the computer for the time directly.** It gets a clock, so a test can set it to any moment. The tests also run in a time zone far from ours, such as `Pacific/Auckland`, which shows where we forgot a rule.

**The cost of storing a future concert in UTC:** if a country changes its rules, such as when the EU abolishes summer time, a concert at 20:00 would show 19:00. Then we correct the future concerts there once. Storing the local time would avoid that, but it needs a second field in UTC for sorting, and the two must always agree. We chose the simple way, because such a change is rare.

### Names

| Kind | Rule | Example |
| :--- | :--- | :--- |
| **It happened** | `date` and a past tense | `dateCreated`, `dateSent` |
| **It is planned** | What it is, and `Date` | `startDate`, `nextAttemptDate` |
| **Already in schema.org** | Its own name | `doorTime`, `validFrom`, `validThrough`, `expires` |

In schema.org a name with "date" can include a time, and ours always does. A date without a time ends with `Day`, such as `salesDay`.

## 3. Values

| What | Rule | Example |
| :--- | :--- | :--- |
| **Money** | Stored once, as a whole number of cents, so nothing is lost by rounding. The API gives both `priceInCents` and schema.org's `price`, which the backend calculates. A request sends only the cents | `"priceInCents": 5000, "price": "50.00"` |
| **Currency** | ISO 4217, always next to an amount | `EUR` |
| **ID in the database** | A UUID. We use version 7, which sorts by time, so new rows stay together in an index | `0198c2f0-7b3e-…` |
| **ID outside the database,** such as in the API, an address or a log | A prefix of three letters, an underscore, and the UUID without hyphens. The prefix comes from the everyday word and isn't the table's name. The list is in `apps/backend/src/ids.ts`. An ID with another prefix, or none, is not found | `con_0198c2f07b3e…` |
| **Secret code,** such as in a ticket or a link | Fully random, never an ID, because version 7 shows when it was made | `ticketToken` |
| **Fake key or password,** such as in `compose.yaml` or a test | Must not look like a real one, so no scanner or reader takes it for a leak. It says in plain words that it is fake, and has no company's prefix such as `sk_` or `whsec_` | `only-for-your-own-computer` |
| **Country and language** | ISO 3166-1 and BCP 47 | `NL`, `nl-NL` |
| **Unknown or not there** | `null`, never an empty text or 0 | `"dateSent": null` |

## 4. API
Our API uses GraphQL, as [ADR-006](adr/006-tech-stack.md) decides. The file `schema.graphql` is the contract.

**Names and values are the same as in the data model.**

| What | Rule | Example |
| :--- | :--- | :--- |
| **Type** | The name of the table | `MusicEvent` |
| **Query for one thing** | The type in camelCase | `musicEvent(id: "con_…")` |
| **Query for a list** | Its plural | `musicEvents(first: 20)` |
| **Change** (a mutation) | A verb first, then what it changes | `placeOrder`, `cancelMusicEvent` |
| **Input of a change** | One `input`, with a type that is named after the change | `PlaceOrderInput` |
| **Value from a fixed list** | Spelled as in the database, not in capitals | `paid` |
| **A moment** | The type `DateTime`, always in UTC | `"2027-07-10T18:00:00Z"` |
| **Required** | An `!`. Without it, the answer can be `null` | `name: String!` |

- **Placing an order carries an idempotency key,** so that a retry is recognised.
- **A long list comes in pages.** The answer contains a `nextCursor` for the next page. Page numbers would skip or repeat rows when something new is added.
- **Every type says whether it may be cached,** and whether it is public or private.
- **The API has no version number.** We add fields, and mark an old one as `@deprecated` before we remove it.

### Errors
An error has a fixed `code` that a program can act on, and a sentence for people. It never shows a password, a query or our code.

```json
{"message": "Not enough tickets left", "extensions": {"code": "soldOut"}}
```

| Code | When |
| :--- | :--- |
| **`unauthenticated`** | We don't know who you are |
| **`forbidden`** | We know who you are, but you may not do this |
| **`notFound`** | It doesn't exist, or you may not know that it does |
| **`invalidInput`** | We can read it, but a value is wrong, such as 11 tickets |
| **`queryTooExpensive`** | The query asks for too much at once |
| **`internal`** | Something broke on our side. The details are only in our logs |
| **Its own code** | It clashes with what is there, such as `soldOut` |

**`invalidInput` can also name the `field`,** such as `offers.0.priceInCents`, so a screen can show the mistake next to it.

GraphQL usually answers with HTTP status 200, also when there is an error. So a program looks at the `code`, not at the HTTP status.

## 5. Files and Code

- **Files and folders are in kebab-case:** `music-event.ts`, `one-page-brief.md`. This is the one exception to "spelled the same everywhere". A Mac sees `MusicEvent.ts` and `musicEvent.ts` as the same file, and Linux doesn't, so capitals can work on one and break on the other.
- **Code follows the names above:** a type is `MusicEvent`, and a variable or function is `startDate`. TypeScript has the same habits, so it needs no other rules.
- **A formatter decides the layout.** We use Prettier with its standard settings, so nobody has to discuss it.
- **A comment says why,** when the code can't. What the code does should be clear from its names.
- **The name of a test is a sentence** about behaviour: "refuses a time that doesn't exist".
- **A log line is JSON** with the same field names. It has no names, email addresses, passwords or tokens, only IDs.

## 6. Git

- **The title of a commit or a pull request starts with a verb** that says what the change does: "Add the roadmap", "Propose ADR-003: the data model". It has at most 72 characters and no full stop.
- **The text below it says why,** when the title isn't enough.
- **A branch is short, in kebab-case, and starts with a verb:** `add-glossary`. Branches that Claude's tools name themselves, such as `claude/…`, are fine too.

## 7. Text for the Owner

Questions, designs and pull requests follow the ideas of [ASD-STE100](https://www.asd-ste100.org/), a standard for simple technical English. We follow its style, not its dictionary.

- **One idea per sentence.** An instruction has at most 20 words, and another sentence at most 25.
- **One word has one meaning,** and we use the same word each time. The [glossary](glossary.md) has our words.
- **Active and present:** "The worker sends the email", not "The email will be sent".
- **A list or a table** for three or more things.
- **A drawing** when something has steps, or parts that talk to each other.

## 8. Who Guards This

A script can check most of this page: the titles in Git, file names, names in the database, and times without a zone. We add each check in its own pull request, together with the first file it guards. Until then, Claude follows this page and the Owner sees it in the pull request.
