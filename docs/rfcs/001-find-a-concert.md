# RFC-001: Find a Concert

**Status:** Implemented

This is the design of step 3 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-006](../adr/006-tech-stack.md) and [ADR-008](../adr/008-interface-components.md).

**In short:** the front page lists upcoming concerts and has one search box. Each concert has its own page with ticket types, prices and whether they are still available. Buying follows in step 4.

## 1. User Stories

| # | As a visitor | It works when |
| :--- | :--- | :--- |
| **F1** | I see which concerts are coming, so I can discover something | The front page shows upcoming concerts, soonest first, 20 per page. A link leads to later ones |
| **F2** | I search for something I have in mind, so I don't read the whole list | One box finds a concert by its name, artist, venue or city. Finding nothing tells me what to try next |
| **F3** | I open a concert, so I can decide whether to go | I see who plays, where, when the doors open and when it starts, in the time of the venue |
| **F4** | I see the ticket types and prices, so I know what it costs me | Each type shows its full price, and whether I can still get it |
| **F5** | I know that this is a demo, so I'm never misled | A band at the top of every page says so. It can't be closed |
| **F6** | I can do all this on my phone, or with only a keyboard | Everything works from 360 pixels wide, without a mouse, and in light and dark |
| **F7** | I can share or save what I see | A concert and a search each have their own address, and the Back button works |

## 2. What a Visitor Sees

| Address | Page |
| :--- | :--- |
| `/` | The band, the search box and the list |
| `/?search=paradiso` | The same page with results |
| `/concerts/<id>` | One concert |
| `/status` | The system status, which is the front page today |

**The band says:** "This is a demo website for learning. The concerts are made up, and no tickets are really sold." It replaces the line at the bottom of the page.

**In the list,** a concert shows its drawing, name, date, venue, city and lowest price, plus a label if there is something to know.

**On the concert page** there is no Buy button yet. A button that does nothing would be a broken promise.

**The drawings** are simple shapes that our code makes from the ID of the concert, so each concert always has the same one. They use the colours of the [design guide](../design/design-guide.md). A screen reader skips them.

### Labels for a ticket type
The backend decides, and the first line that fits wins.

| Label | When | Value in the API |
| :--- | :--- | :--- |
| **Sale ended** | The concert started or was cancelled, or the sale of this type is over | `saleEnded` |
| **On sale from …** | Its sale starts later | `onSaleLater` |
| **Sold out** | None left | `soldOut` |
| **Sale paused** | The organiser paused it | `salePaused` |
| **Few left** | 10 or fewer | `limitedAvailability` |
| No label | More than 10 left | `inStock` |

- **A withdrawn ticket type** isn't shown.
- **Ticket types can share places.** What is left of a type is the lower of its own counter and that of the shared places.
- **In the list,** a concert says "Sold out" when no type is left, and "Few left" when 10 or fewer tickets are left in total.
- `soldOut`, `limitedAvailability` and `inStock` are schema.org's words. It has none for the other three.

### When something is different

| What if … | The visitor sees |
| :--- | :--- |
| **The search finds nothing?** | "No concerts found for 'xyz'. Check the spelling, or search for a city." And a link to all concerts |
| **The concert is cancelled?** | "Cancelled", in the list and on its page |
| **It is postponed?** | "Postponed. The new date isn't known yet." The old date is no longer shown as the date |
| **It has a new date?** | The new date, with the label "New date" |
| **It has started, or is over?** | It leaves the list. Its page still opens, and says so |
| **The address is wrong, or the concert isn't published?** | "We can't find this concert." The two look the same, so nobody can discover a concert before it is announced |
| **The backend doesn't answer?** | "We can't show the concerts right now. Try again in a minute." |

Cancelling and moving a concert is built in Phase 3. The demo data already has such concerts, so the pages can show them now.

## 3. How It Works

### Tables
We build eight of the 28 tables of ADR-003, with only the fields that this step uses.

| Module | Tables |
| :--- | :--- |
| **Identity** | Organization |
| **Catalog** | Place, MusicGroup, MusicEvent, MusicEventPerformer, Offer |
| **Inventory** | StockPool, Stock |

The database refuses a counter below zero or above its capacity, a negative price, and an end before a start. Drizzle writes the migrations, and one command runs them before the backend starts.

### API

```graphql
musicEvents(search: String, first: Int! = 20, after: String): MusicEventPage!
musicEvent(id: ID!): MusicEvent
```

- **`musicEvents`** gives the concerts and a `nextCursor`. The cursor holds the start and the ID of the last concert, because two can start at the same moment.
- **Limits:** at most 50 concerts at once, and a search of at most 100 characters. Anything else is `invalidInput`.
- **Catalog answers both queries.** For the labels it asks Inventory about all concerts of the page at once, and for the organiser's name it asks Identity. It never reads their tables.
- **The database's clock** decides what is upcoming and what is on sale.

### Search
Every word must appear somewhere in the name, an artist, the venue or the city. Capitals and accents don't matter, so "beyonce" finds "Beyoncé". PostgreSQL does this with its own `unaccent` extension.

| We chose | Instead of | What it costs |
| :--- | :--- | :--- |
| **Look through every upcoming concert** | A search index, or a search engine | A typo finds nothing, and it becomes slow with millions of concerts. The "slow search" lab measures exactly that |
| **A cursor and a link to later concerts** | Page numbers, or a list that loads while you scroll | You can't jump to page 7 |

### Caching
The web app keeps the first page and each concert page for 10 seconds, so a rush of visitors doesn't become a rush on the database. A label can be that much too old. The purchase in step 4 checks the real counter. Other pages of the list and searches aren't kept, because their number has no limit.

### Time
A concert is shown in the time of its venue. If the visitor's device is in another time zone, the browser adds "Amsterdam time". Without scripts, only that addition is missing.

### Search engines
We ask them not to list any page. A made-up concert at a real venue would look real in their results, where nobody sees the band. The title of every page also contains "demo", for when someone shares a link.

## 4. The Demo Data
About 60 concerts in the next 12 months, counted from the day the data is loaded. It loads on the first start, when the tables are empty. Step 8 makes it renew itself.

**As real as possible, with one limit:**

| What | Real or made up |
| :--- | :--- |
| **Venues** | Real, with their real address, time zone and largest capacity. We note the source of each. No logos or photos of them |
| **Artists and organisers** | Made up, but they sound real. A real artist would seem to have announced a show they know nothing about |
| **Ticket types and prices** | Made up, but like those of a similar concert |

**Situations from real life that must be in it:**
- A stadium, an arena and a small club, in at least three time zones and three currencies.
- One artist who plays two nights in a row, and a concert with two support acts.
- A concert that is sold out, one with a few tickets left, and one where only one ticket type is sold out.
- An early price that has ended, and a sale that hasn't started.
- Adult and child tickets that share places.
- A concert that is cancelled, one that is postponed, and one with a new date.
- A concert that ends after midnight, one with an unknown end, and one in the week after the clock changes.
- Names with accents, a very long name, and two concerts that start at the same moment.
- A concert that isn't published yet.

## 5. How We Test It
We need no new type of test. Vitest and Playwright, with axe for accessibility, cover these risks:

| Risk | Test |
| :--- | :--- |
| A wrong label, or a wrong count with shared places | Every row of the label table, with 11, 10, 1 and 0 tickets left |
| A concert is skipped or shown twice between pages | Two concerts with the same start, on the border of a page |
| A wrong hour | Tests run in the time zone of Auckland, with concerts around a clock change |
| Someone sees an unpublished concert | Ask for it through the list, the search and its address |
| A search breaks the query | Searches with `%`, `_`, quotes and 101 characters |
| A database query for each concert in the list | Count the queries for 1 and for 20 concerts |
| It doesn't work for everyone | The journey of F1 to F7 on a phone and a laptop, with only a keyboard, in light and dark |

## 6. How We Build It

| Pull request | What it adds |
| :--- | :--- |
| **1. The data** | The tables, the migrations, the demo data and the two queries |
| **2. The concert page** | F3, F4 and F5, with the components it needs |
| **3. The front page** | F1, F2 and the full journey for F6 and F7. It moves the status page and ticks the box in the roadmap |

**New components:** demo band, link, button, search field, message, concert row and concert drawing. The status label and the page frame exist already. Every component is on the page that shows them all.

**New library:** `drizzle-kit`, which writes Drizzle's migrations. It is only used while building.

## 7. Not in This Step
- **Buying,** which is step 4.
- **Filters** for date, genre or price. They fit next to the search box later, as extra arguments of `musicEvents`.
- **Hiding the concerts of a suspended organiser.** Suspending is part of Phase 3.
- **Other languages.** The site is in English.
