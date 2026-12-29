# Roadmap: Now, Later and Not at All

> Merging this page means the Owner agrees with every line in it. The [glossary](glossary.md) explains our words and rules. The [brief](brief/one-page-brief.md) says why we do this.

| Stage | What exists when it ends | When |
| :--- | :--- | :--- |
| **1. Marketplace** | Customers and organisers can use a running, monitored marketplace | **Now** |
| **2. MCP** | An AI app can use the marketplace | Later |
| **3. Labs** | Visitors can play with common problems and possible new features | Later |

Only a phase that we work on has checkboxes. We write the milestones of the next phase when we get there, because each phase can change what the next one needs. Phase 2 and Phase 3 are both open, because going online waits for the Owner.

## Stage 1: Marketplace

### Phase 1: System design (all decisions made)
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

### Phase 2: One ticket, from start to finish (its open steps wait for the Owner)
**Goal:** the smallest marketplace that really runs.

**The base**
- [x] **1. Everything starts with one command.** All programs run in containers, almost empty. A page shows whether each part works, and one command runs every test.

**A customer buys**
- [x] **3. Find a concert.** Visitors browse made-up concerts, on a phone, on a laptop, and with only a keyboard. *Needs 1.*
- [x] **4. Hold tickets as a guest.** The tickets are held for a while, and go back when nobody pays. *Needs 3.*
- [x] **5. Pay and get the tickets.** The payment is simulated. A double click, a failed payment or a crash never charges or issues twice, as [ADR-004](adr/004-idempotent-purchases.md) asks. *Needs 4.*
- [x] **6. Get the confirmation email.** It arrives in a demo inbox, with a link that opens the order again. *Needs 5.*

**Go online** (when the Owner says so)
- [ ] **2. Try the server on AWS.** The same page runs there. This tests what [ADR-007](adr/007-hosting-and-monitoring.md) left open: the memory, and the private connection to the server. *Needs 1.*
- [ ] **7. Watch it and keep it safe.** Dashboards, alerts, and a backup every night that is restored at once to test it. *Needs 2 and 5.*
- [ ] **8. First version online.** The Owner presses Release, after a security review of guests and their links. We have tried every step in `docs/ops/`, and the demo data renews itself. *Needs 6 and 7.*
- [ ] **9. Load test.** We measure the normal load of [ADR-001](adr/001-first-scope-and-load.md) on a separate copy, and check that nothing was oversold. *Needs 8.*
- [ ] **12. The first post.** Next to the marketplace, it tells how we got from the request to the stack. *Needs 8, and 9 if it uses those results.*

**An organiser sells**
- [x] **10. Sign in as an organiser: the backend.** There are demo accounts for an owner and for staff, and each can do and see what their role allows. *Needs 6.*
- [x] **11. Put a concert on sale: the backend.** An organiser creates a concert, publishes it, and sees how many tickets are sold. The Owner tries it with requests. *Needs 10.*

**The screens for the whole backend** come in four parts, in this order. They take the place of step 13, and also have the screens for steps 14 to 20 of phase 3.
- [x] **13a. Customers with an account.** Sign in, seats, discount codes, paying and returning tickets, and the shared components for the other parts. *Needs 8, 14, 16 and 17.*
- [ ] **13b. Organisers sell.** The dashboard, concerts and their tickets, sales, discount codes and refund requests. That updates the screens in [RFC-004](rfcs/004-organiser-dashboard.md). *Needs 13a.*
- [ ] **13c. Sharing, the team and money.** Tickets for friends, links of an organiser, employees and payouts. *Needs 13b and 20.*
- [ ] **13d. Admin and Dutch.** The pages for the platform's own people, and every page in Dutch. *Needs 13c.*

Sign-in gets its own security review before the screens go online.

**Why buying comes before the dashboard:** it is the hardest part, and every release ends with a test purchase.

**Designs (RFCs) come first** for 3, for 4 and 5 together, and for 6, for 10, 11 and 13 together, and for 12. The others show customers and organisers nothing new. If one does after all, it gets an RFC too.

**Done when** anyone can buy a ticket and put a made-up concert on sale, online and monitored, without signing up.

### Phase 3: Both sides (the backend is done)
**Goal:** a marketplace complete enough to add MCP to. We build one step after the other, the foundation first.

- [x] **14. Accounts and roles.** Visitors create their own account with a made-up address, reset their password, buy tickets with it, and start their own organiser. The limit on wrong passwords comes first. The platform's own support and admins get their roles here. *Needs 10.*
- [x] **15. Changes, refunds and sales.** An organiser cancels or moves a concert, and sees and manages the sales. Everyone with a ticket hears about a change, and gets their money back if the concert is cancelled. An admin can do the same for every organiser. *Needs 14 and 16.*
- [x] **16. Numbered seats.** A customer chooses the exact seats, and two people never get the same one. *Needs 14.*
- [x] **17. Fees, discount codes and payouts.** Stagedoor earns a fee, in every currency that we sell in. An admin changes it without a release, or starts a promotion for all concerts. Organisers make discount codes, and are paid after the concert. All money is simulated. *Needs 15.*
- [x] **18. A team that shares tickets.** The owner adds employees, who create and publish concerts. The organiser shares a few unsold tickets with a link, to pay or as a gift. *Needs 17.*
- [x] **19. Languages.** A customer chooses English or Dutch, and gets every email in it. *Needs 15.*
- [x] **20. Share tickets with friends.** A customer buys for a group and sends each friend a ticket, to pay or as a gift. *Needs 18 and 19.*

**Designs (RFCs) come first.** Steps 15 and 16 share [RFC-006](rfcs/006-seats-changes-and-refunds.md). We build 16 before 15, because a refund also gives a seat back. Steps 17 to 20 share [RFC-007](rfcs/007-fees-codes-and-links.md).

**Why accounts come first:** orders and the inbox accept only guests today. Every feature for customers that we build before accounts must be changed again.

**Later, without a date:** uploaded files, questions to support, merch, and scanning tickets at the door. We designed [their tables](research/complete-data-model.md) already.

## Stage 2: MCP
We add MCP to the marketplace as a team would to a codebase it already has: the server, the host and the client inside it. The API for organisers comes with it, so we decide only once how a program gets access. First we decide what an AI model may do alone, and what needs a person's yes. A post shows what was hard.

## Stage 3: Labs
One lab at a time. The next one starts when the current one is finished, with its measured results and its post.

1. **Slow search:** finding an event among millions of records.
2. **A sudden rush:** many people want the same tickets at the same moment.
3. **After that:** the Owner picks the next problem or new feature.

## Not at All
- Everything the brief [does not claim](brief/one-page-brief.md#what-we-will-not-claim), such as real tickets and real payments.
- Real personal data. Customers and organisers are made up, like the events.
- Apps for the App Store or Google Play. The marketplace runs in the browser.
