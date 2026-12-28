# Roadmap: Now, Later and Not at All

> Merging this page means the Owner agrees with every line in it. The [glossary](glossary.md) explains our words and rules. The [brief](brief/one-page-brief.md) says why we do this.

| Stage | What exists when it ends | When |
| :--- | :--- | :--- |
| **1. Marketplace** | Customers and organisers can use a running, monitored marketplace | **Now** |
| **2. MCP** | An AI app can use the marketplace | Later |
| **3. Labs** | Visitors can play with common problems and possible new features | Later |

Only the current phase has checkboxes. We write the milestones of the next phase when we get there, because each phase can change what the next one needs.

## Stage 1: Marketplace

### Phase 1: System design (now)
**Goal:** go from *"We want a system to compete with Eventbrite"* to a tech stack, one decision at a time. No marketplace code yet.

- [x] **Check:** a script guards our rules for ADRs, before the first one is merged
- [x] **ADR: [What do we build first, and for how many people?](adr/001-first-scope-and-load.md)** What customers and organisers can do, what we leave out, and how much load it must handle on a normal day and in a rush
- [x] **ADR: [Which parts does it have?](adr/002-parts-of-the-system.md)** What each part does, which data it keeps, and how the parts talk to each other
- [x] **ADR: [Which data do we keep?](adr/003-data-model.md)** The tables, how they relate, and which rules the database guards
- [x] **ADR: [How does a retry never charge or issue twice?](adr/004-idempotent-purchases.md)** What happens after a double click, a lost response, or a crash halfway through a purchase
- [x] **ADR: [Which parts come later, and what happens in a rush?](adr/005-later-modules-and-waiting-room.md)** Three more modules, every channel for messages, and a waiting room
- [x] **ADR: [Which tech stack?](adr/006-tech-stack.md)** Options compared against the decisions above
- [x] **ADR: [Where does it run, and how do we watch it?](adr/007-hosting-and-monitoring.md)** Hosting, releases, monitoring and keeping the cost down

**Done when** the Owner can explain, without help, how the request led to each choice.

### Phase 2: One ticket, from start to finish
**Goal:** the smallest marketplace that really runs.

- An organiser puts a made-up event on sale in a dashboard.
- A customer finds it and buys a ticket with a simulated payment.
- It is online, monitored, and open to anyone without signing up.
- The first post, next to the marketplace, tells how we got from the request to the stack.

### Phase 3: Both sides
**Goal:** a marketplace complete enough to add MCP to.

- Organisers can also offer tickets through an API.
- Organisers can see and manage their sales in the dashboard, and give discount codes.
- Everyone uses the same dashboard. It shows each user the parts that their role allows, also to the platform's own support and admins.
- Whatever else the first ADR asks for.

## Stage 2: MCP
We add MCP to the marketplace as a team would to a codebase it already has: the server, the host and the client inside it. First we decide what an AI model may do alone, and what needs a person's yes. A post shows what was hard.

## Stage 3: Labs
One lab at a time. The next one starts when the current one is finished, with its measured results and its post.

1. **Slow search:** finding an event among millions of records.
2. **A sudden rush:** many people want the same tickets at the same moment.
3. **After that:** the Owner picks the next problem or new feature.

## Not at All
- Everything the brief [does not claim](brief/one-page-brief.md#what-we-will-not-claim), such as real tickets and real payments.
- Real personal data. Customers and organisers are made up, like the events.
- Apps for the App Store or Google Play. The marketplace runs in the browser.
