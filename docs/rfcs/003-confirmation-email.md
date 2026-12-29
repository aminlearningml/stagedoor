# RFC-003: The Confirmation Email

**Status:** Implemented

This is the design of step 6 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-004](../adr/004-idempotent-purchases.md) and [ADR-006](../adr/006-tech-stack.md), and continues where [RFC-002](002-hold-and-pay.md) stops.

**In short:** after paying, a guest gets an email in a demo inbox on our own site. Its link opens the order again, also in another browser. If the email can't be delivered, the guest corrects the address and sends it again.

## 1. User Stories

| # | As a guest | It works when |
| :--- | :--- | :--- |
| **E1** | I get a confirmation after paying, so I know that it worked | The email is in the demo inbox within seconds. It names the concert, the tickets and the total |
| **E2** | I open my order from the email, on any device | The link shows the order and its tickets in a browser that never saw them |
| **E3** | I hear it when the email can't be delivered, and correct the address | The order page says so. After I correct the address, the email arrives |
| **E4** | I can try what happens when an email is slow or bounces | Two special addresses do that, and the payment form names them |
| **E5** | Nobody else reads my email or opens my order | The inbox shows only the emails of my own session. The link can't be guessed |

The demo band is on every page, and everything works on a phone and with only a keyboard, as in RFC-001.

## 2. What a Guest Sees

| Address | Page |
| :--- | :--- |
| `/inbox` | The demo inbox: the newest 20 emails of this guest. Every page links to it |
| `/inbox/<id>` | One email |
| `/orders/<id>` | The order page of RFC-002, now with what happened to the email |
| `/orders/<id>/open?code=…` | The link in the email. It goes on to the order page at once |

### The email

> **Subject:** Your tickets for The Late Trams
>
> You paid €100.00 for 2 tickets. Enjoy the concert.
>
> **The Late Trams**, Saturday 10 July 2027, 20:00, Paradiso, Amsterdam. Doors open at 19:00.
>
> 2 × Standing, €100.00
>
> **Open your order:** the link. Anyone with this link can see your tickets, so share it only with people you trust.
>
> This is a demo. The concert is made up, and no ticket was really sold.

It exists as HTML and as plain text, with the same words. The times are those of the venue.

### The demo inbox
- **It says what it is:** "This is a demo inbox. Nothing is sent to a real address." It also gives the tip to copy the link and open it in a private window, because that shows what the link is for.
- **Empty:** "No emails yet. You get one after you pay for tickets."
- **It belongs to the session, not to an address.** If anyone could type an address to see its emails, they could open someone else's order.

### The order page

| The email is | The guest sees |
| :--- | :--- |
| **On its way** | "We're sending your confirmation to guest-7f3a@example.com." The page updates itself |
| **Delivered** | "Your confirmation is in the demo inbox", with a link to it |
| **Bounced,** which means that the address refused it | "We couldn't deliver your confirmation to bounce@example.com. Correct the address and send it again." With a field and a button |
| **Failed** after many attempts | "We couldn't send your confirmation. Send it again." The same field and button |
| **Sent again 3 times already** | "We couldn't deliver your confirmation. You can always find your tickets here." |

**The tickets never depend on the email.** The order page shows them as soon as the order is paid.

### Trying the failures
Under the email field of the payment form we add: "Try `bounce@example.com` for an email that can't be delivered, or `slow@example.com` for one that takes a minute." Amazon's email service has [special addresses like these](https://aws.amazon.com/blogs/messaging-and-targeting/introducing-the-amazon-ses-mailbox-simulator) too.

### Opening the link

| What if … | Then |
| :--- | :--- |
| **It is another browser?** | The guest sees the order, its tickets and a refund if there is one. There is nothing to change, and no email address |
| **That browser has orders of its own?** | They stay. The link doesn't sign anyone in or replace a session |
| **It is the browser that bought the tickets?** | The normal order page |
| **The link has expired, was replaced, or is wrong?** | "This link doesn't work any more. Open your order in the browser you ordered with, or use the newest email." The same words in all three cases |

## 3. The Link
**It gives the right to look at one order, and nothing else.** A guest may forward the email to a friend. With a sign-in link, that friend could also see and change the guest's other orders.

| What | We chose | Because | What it costs |
| :--- | :--- | :--- | :--- |
| **How often it works** | As often as you like | Some mail scanners open every link first, and [a link that works once is then used up](https://github.com/supabase/auth/issues/1214) | Whoever has the email can see the order |
| **How long it works** | Until 7 days after the concert starts | You need it at the door, and shortly after | A concert that moves needs a new link. In Phase 3 the email about the new date brings one |
| **When it stops earlier** | When the guest sends the email to another address | The first address may belong to someone else | An old email then has a dead link |

- **The code is random,** 32 bytes, and the database keeps only its hash, as with a session. A new code is made for each attempt to send, because we can't read back an old one.
- **The code leaves the address bar at once.** The web app puts it in a cookie that scripts can't read and that the browser sends only to the page of this order. Then it goes on to `/orders/<id>`. So the code isn't in a bookmark, a screenshot or the address that another site gets to see. The cookie is gone when the browser closes, and the link works again.
- **Opening the link changes nothing in the database,** so a scanner does no harm.
- **From the web app to the backend, the code travels in a header,** like the session token. A query is a GET request, and its address could end up in a log.

## 4. How Sending Works

### Tables

| Module | Table | What is new |
| :--- | :--- | :--- |
| **Notifications** | Message | All statuses of ADR-003, `attempts`, `nextAttemptDate`, `dateSent`, and `sendNumber`: 1 for the first email, and one more each time the guest sends it again |
| **Notifications** | MessageHistory | New: each attempt, and each report from the email simulator |
| **Identity** | GuestAccessToken | New: the user, the order, the hash of the code, `expires` and `dateRevoked` |

**The database refuses:** the same report twice, a `sendNumber` above 4, and a status that isn't in the list.

### From payment to inbox
1. **Save.** RFC-002 already saves the Message in the transaction that marks the order as paid. That transaction now also saves a pg-boss job. So a crash can't lose one of the two.
2. **Take.** The worker marks the Message as `sending`, adds an attempt and makes the code for the link, in one transaction.
3. **Send.** It writes the email and gives it to the email simulator. It waits at most 3 seconds, with no transaction open.
4. **Accepted:** the Message is `sent`. **No answer, or an error:** it is `queued` again, with the time of the next attempt.
5. **Report.** The simulator tells the backend that the email was delivered or bounced.

**The job that already runs every minute is the safety net.** It sends every Message whose next attempt is due, and every one that has been `sending` for more than a minute, because then the worker stopped halfway.

**After 8 attempts, in about 22 hours,** the Message is `failed`, and we log an error. The waits are 1, 5 and 15 minutes, and 1, 3, 6 and 12 hours.

**A retry doesn't arrive twice.** Each email has an ID, made of the Message and its `sendNumber`. The simulator keeps the first email with an ID and ignores the next. A real provider may not do that. ADR-002 accepts a second copy.

**Emails that RFC-002 saved before this step existed** are sent as soon as it runs.

### Reports
`POST /webhooks/email` on the backend takes them. It is not part of GraphQL and needs no app key, because the signature is the proof.

- **The signature** follows [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md), as ADR-006 decides. The backend checks it over the exact bytes it received, and refuses a report that is more than 5 minutes old.
- **A report can come twice, late, or before we saved "accepted".** The same report counts once, and `delivered` or `bounced` never goes back to `sent`. A report about an earlier `sendNumber` is saved, but changes nothing.
- **When the backend doesn't answer,** the simulator tries again for a day. If no report ever comes, the Message stays `sent`.

### Sending again
Only the guest's own session can do this, and only when the Message is `bounced` or `failed`. In one transaction, all earlier links of the order stop working, the address is saved, `sendNumber` goes up and the Message is `queued` again with 0 attempts. A double click finds a Message that is already queued, and changes nothing.

### API

```graphql
messages: [Message!]!                                          # the demo inbox, newest first, at most 20
message(id: ID!): Message                                      # one email, with its HTML and text
linkedOrder(id: ID!): LinkedOrder                              # what the link shows. The code is in a header
resendConfirmation(input: ResendConfirmationInput!): Order!    # order and email address
```

An `Order` also gets its `confirmation`: the address, the status, and whether the guest can send it again. `LinkedOrder` is a type of its own without those, so a link can't show them by mistake. The ID of a Message starts with `msg_`.

| New error | When |
| :--- | :--- |
| `alreadySent` | Sending again while the email is on its way or delivered |
| `resendLimit` | The guest has sent it again 3 times |

### Who does what
- **Notifications** decides when to send, and keeps what happened. **Orders** knows what is in the email. Orders already calls Notifications, so the worker hands Notifications a function from Orders. Otherwise the two modules would depend on each other in a circle.
- **The inbox asks the backend,** which finds the guest's own Messages and gets those emails from the simulator. The web app never talks to the simulator. The code of a link exists only in the email itself, as with a real mailbox.
- **A new setting, `WEB_URL`,** is the address of our site for the link.

### The email simulator

| Request | What it does |
| :--- | :--- |
| `PUT /emails/<id>` | Accepts an email: address, subject, HTML and text. The same ID again changes nothing |
| `GET /emails?id=…&id=…` | Gives the delivered emails with these IDs |

It delivers at once, after a minute for `slow@example.com`, and never for `bounce@example.com`. Then it reports. It refuses every address that doesn't end in `@example.com`. It keeps its emails and unsent reports in a file, like the payment simulator.

## 5. Showing an Email Safely
An email holds names that someone typed, and from step 11 organisers type them.
- Every value is escaped when we write the HTML, and a subject has no line breaks.
- The inbox shows the HTML in a frame of its own (a sandboxed `iframe`), where no script runs. Links open in a new tab.
- A button shows the plain text instead.

## 6. How We Test It
We need no new type of test.

| Risk | Test |
| :--- | :--- |
| A paid order has no email | Stop after each step, and run the job again. Pay while the simulator is down, then start it |
| An email arrives twice | Two workers at once, and a lost answer from the simulator |
| Someone sees another guest's email or order | Every new query and change with the session of another guest, without one, and with the code of another order |
| A link gives more than looking | Try to pay, let go and send again with only a code |
| An old link still works | After it expired, and after sending to another address |
| Someone makes up a report | A wrong signature, an old one, and the same one twice |
| Reports arrive in a strange order | Delivered before accepted, and a bounce of an earlier `sendNumber` |
| A code or an address ends up in a log | Read the logs of a whole purchase, and of opening the link |
| An email runs a script | A concert whose name is a piece of HTML |
| It doesn't work for everyone | The journeys E1 to E5 in a browser, on a phone and with only a keyboard. E2 uses a second browser that already has an order |

## 7. How We Build It
This starts when step 5 is merged.

| Pull request | What it adds |
| :--- | :--- |
| **1. The email simulator** | Accept, deliver, bounce and report |
| **2. Send and hear back** | The tables, the job, the reports, the link and the API |
| **3. The screens** | E1 to E5. It ticks step 6 in the roadmap, and this RFC becomes Implemented |

**Only one pull request at a time is ready to merge.** The next one stays a draft until it points at `main`.

**New components:** a frame that shows an email safely. The rest exists.

**New library:** [`standardwebhooks`](https://www.npmjs.com/package/standardwebhooks) (MIT, no dependencies of its own), to sign and check reports. We write the layout of the email ourselves. React Email and MJML mainly help with many emails and with real mail apps, and we have one email and our own inbox.

## 8. Not in This Step
- **Other emails,** such as for a refund, a moved concert or a password. They can use the same tables and the same way of sending.
- **Real email.** Then we look at the layout and the provider again.
- **Support that corrects an address.** That comes with the Support module in Phase 3.
- **Cleaning up** old emails, codes and history. We do that in step 8, together with old orders.
- **A limit on requests per visitor.** The security review before step 8 looks at it, and at the links.
