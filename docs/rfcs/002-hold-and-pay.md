# RFC-002: Hold Tickets and Pay

**Status:** Implemented

This is the design of steps 4 and 5 in the [roadmap](../00-roadmap.md). It relies on [ADR-002](../adr/002-parts-of-the-system.md), [ADR-003](../adr/003-data-model.md), [ADR-004](../adr/004-idempotent-purchases.md) and [ADR-006](../adr/006-tech-stack.md).

**In short:** a guest picks tickets and presses "Hold tickets". The tickets are theirs for 10 minutes. If they pay in that time, they get the tickets. If not, the tickets go back on sale. We build holding first (step 4), then paying (step 5).

## 1. User Stories

| # | Step | As a guest | It works when |
| :--- | :--- | :--- | :--- |
| **H1** | 4 | I pick how many tickets I want, so I can buy them together | I choose up to 10 tickets, of one or more types, and see the total |
| **H2** | 4 | I hold them without signing up, so nobody else takes them while I pay | The order page shows my tickets, the total and "Held until 20:14" |
| **H3** | 4 | I let them go when I change my mind | They are back on sale at once |
| **H4** | 4 | I find my order again after I closed the page | "My orders" lists my orders for 7 days, in the same browser |
| **P1** | 5 | I pay and get my tickets | The order page says "Paid" and shows each ticket |
| **P2** | 5 | I try again after a declined payment | My tickets are still held, and I haven't been charged |
| **P3** | 5 | I'm never charged twice, whatever goes wrong | A double click, a lost answer or a crash gives one payment and one set of tickets |
| **P4** | 5 | I get my money back if I paid too late | The order page says so, and shows the refund |

F5 and F6 of [RFC-001](001-find-a-concert.md) apply here too: the demo band is on every page, and everything works on a phone and with only a keyboard.

## 2. What a Guest Sees

| Address | Page |
| :--- | :--- |
| `/concerts/<id>` | Now with a number to choose per ticket type, the total, and "Hold tickets" |
| `/orders/<id>` | One order, from held to paid |
| `/orders` | My orders, with those for the same concert together. The concert with the newest order comes first. Every page links to it |

### The order page

| The order is | The guest sees | And can |
| :--- | :--- | :--- |
| **Held** | "Your tickets are held until 20:14. Pay to keep them." | Pay, or let them go |
| **Held, but the time is up** | "Your time is up. These tickets can go back on sale at any moment." | The same |
| **Being paid, no answer yet** | "We're checking your payment. You won't be charged twice." The page updates itself | Wait, or come back later |
| **Declined** | "Your payment didn't go through. You haven't been charged. Try again." | The same as held |
| **Paid** | "Paid", and each ticket with its type and number, such as "1 of 2" | |
| **Expired** | "Your tickets are back on sale, because they weren't paid in time." | Go back to the concert |
| **Expired, but the payment came in later** | "Your payment came too late. You get the full amount back." | See the refund |
| **Let go** | "You let these tickets go." | Go back to the concert |

- **We show a time, not a countdown,** because the [design guide](../design/design-guide.md) says never to rush someone. It is in the guest's own time zone.
- **There is no code to scan on a ticket yet.** Nothing can scan it before Phase 3.

### My orders
On a page of 20 orders, each concert appears once, with its orders under it. **We group them only on the screen.** Each order stays separate, because it has its own payment, hold and refund. An order that expired or was let go comes last. With several orders that count, the concert also says how many tickets are paid and how many are held. We leave that out when there are more pages, because it could miss an order.

### Paying (step 5)
**There is no card form.** The guest chooses what the simulated payment does: succeed, be declined, or lose its answer. So nobody can type a real card number, and everyone can try the failures.

**The email address is made up.** We fill one in, such as `guest-7f3a@example.com`. The guest can change the part before the `@`. We accept no other ending, so we never send anything to a real inbox.

### When something is different

| What if … | The guest sees |
| :--- | :--- |
| **There aren't enough tickets left?** | "Not enough tickets left. Choose fewer, or another type." Nothing is held |
| **The sale ended or was paused meanwhile?** | "These tickets aren't on sale any more." |
| **They already hold tickets for this concert?** | "You already hold tickets for this concert", with a link to that order. There they can pay or let go |
| **They want to let go while a payment is being checked?** | "We're still checking your payment." The tickets stay held |
| **They open someone else's order?** | "We can't find this order." The same as an address that doesn't exist |
| **Their browser runs no scripts?** | "Turn on JavaScript to hold tickets." Looking at concerts still works |

### Two changes to RFC-001
- **A postponed concert isn't for sale** until its new date is known. Its ticket types say "Sale paused".
- **The lowest price** counts only the types that someone can buy now. If there are none, it counts all types whose sale hasn't ended.

## 3. How Holding Works (step 4)

### Tables

| Module | Tables | Built in |
| :--- | :--- | :--- |
| **Identity** | User, Session | Step 4 |
| **Orders** | Order, OrderItem | Step 4 |
| **Inventory** | Reservation, ReservationItem | Step 4 |
| **Orders** | Payment, Refund | Step 5 |
| **Inventory** | Ticket | Step 5 |
| **Notifications** | Notification, Message | Step 5, only to save the confirmation. Step 6 sends it |

**The database refuses:** the same idempotency key twice for one customer, a second unpaid order of one customer for the same concert, a second hold for one order, more than 10 tickets in an order, and a counter below zero.

### API

```graphql
startGuestSession: GuestSession!
placeOrder(input: PlaceOrderInput!): Order!   # key, concert, and how many of each type
cancelOrder(input: CancelOrderInput!): Order! # lets go of a hold
order(id: ID!): Order
openOrder(musicEventId: ID!): Order           # what I hold for this concert
orders(first: Int! = 20, after: String): OrderPage!
```

| New error | When |
| :--- | :--- |
| `soldOut` | Not enough tickets left |
| `notForSale` | The sale of a ticket type isn't open |
| `alreadyHolding` | This guest has another unpaid order for this concert |
| `keyReused` | The key is known, but the content is different |
| `paymentOpen` | Letting go while a payment is being checked |
| `orderClosed` | Paying or letting go of an order that is no longer waiting for payment |

### Who is calling
- **The app key** of ADR-006 proves that the web app is calling. The backend refuses every API request without it.
- **The first hold starts a guest session,** before the order is sent. Looking around creates no user and no cookie.
- **The cookie** holds a random token, and the database only its hash. Scripts can't read it. It works for 7 days, and each new hold makes it 7 days again.
- **A change must come from our own site.** The web app checks where the request came from.
- **Every query about orders asks for the guest's own orders only.** Orders are never cached.

### Placing an order
The browser makes the key when the guest first presses "Hold tickets", and keeps it for that tab until it has an answer. A refresh doesn't lose it. The rest follows ADR-004:

1. Look for the key. If it exists, return that order.
2. Ask Catalog for the price, and whether each type is for sale.
3. In one transaction: save the order, save the hold, and lower the counters last, in a fixed order.

The price of that moment is saved on the order. The guest sees it before paying.

**When the database refuses the new order,** we look for the key once more, and only then say `alreadyHolding`. Otherwise a double click could get that error for its own order.

### Releasing late holds
A job in the worker runs every minute. It takes one order at a time, locks it, checks its status again, and gives the tickets back in one transaction. If the worker was down, the next run catches up.

**A hold with an open payment waits.** The job releases it only when the payment is declined or cancelled, or 5 minutes after the hold ended. Otherwise someone who paid in the last minute could lose their tickets because an answer was slow. After those 5 minutes, a payment that did succeed is refunded, as ADR-004 says.

## 4. How Paying Works (step 5)

```graphql
payOrder(input: PayOrderInput!): Order!       # order, email address, and what the simulation does
```

1. Lock the order and check that its hold is still there. Save the email address and a payment attempt as `open`.
2. Ask the payment simulator, with the ID of the attempt as key. Wait at most 3 seconds.
3. **Paid:** confirm the hold, create the tickets, mark the order as paid and save the confirmation, in one transaction.
   **Declined:** mark the attempt, so the guest can try again.
   **No answer:** leave it open. The guest sees that we are checking.

A second click finds the open attempt and returns the order as it is.

**The same job finishes open payments.** Each minute it first asks the simulator about every attempt that has been open for more than a minute, and about refunds. Then it releases late holds. So after a lost answer, a guest waits about two minutes at most.

**The payment simulator** can charge, tell what happened to an ID, cancel an ID it never received, and refund. The same ID always gets the same answer. It saves what it did in a file, because a simulator that forgets after a restart would say "never received" about a real charge.

## 5. The Numbers

| What | We chose | Because | What it costs |
| :--- | :--- | :--- | :--- |
| **A hold** | 10 minutes | Abandoned tickets return soon. [Eventbrite's default is 20](https://www.eventbrite.com/help/en-us/articles/435853/how-to-increase-or-decrease-the-amount-of-time-to-complete-an-order/) | A slow buyer can lose the tickets |
| **The job** | Every minute | One simple job that also repairs what a crash left behind | Tickets can return about a minute late |
| **Extra time for an open payment** | 5 minutes | A slow answer doesn't cost someone their tickets | If the simulator is down, those tickets are blocked for longer |
| **Unpaid orders** | One per guest per concert | One person can't easily hold a lot | Clearing cookies gets around it. ADR-001 leaves out protection against bots |
| **A guest session** | 7 days | Someone can come back to their order | On a shared computer, the next person can see it |

## 6. How We Test It
We need no new type of test. Vitest with a real PostgreSQL, and Playwright, cover these risks:

| Risk | Step | Test |
| :--- | :--- | :--- |
| We sell more than there are | 4 | 50 guests want the last 10 tickets at the same moment, also with shared places |
| A retry holds twice, or hears "sold out" | 4 | The same key many times at once, for the last tickets |
| Two purchases wait for each other forever | 4 | Many orders at once, with the same types in a different order |
| Tickets don't come back, or come back twice | 4 | Two jobs at once, and a job while the guest lets go or pays |
| Someone sees or changes another guest's order | 4 and 5 | Every query and change, with the session of another guest, without one, and without the app key |
| A charge or a ticket is made twice | 5 | A double click, a lost answer, two confirms at once, and a stop after each step |
| Money is kept without tickets | 5 | A payment that succeeds after the hold was released |
| A token or an email address ends up in a log | 4 and 5 | Read the logs of a whole purchase |
| It doesn't work for everyone | 4 and 5 | The journeys H1 to H4 and P1 to P4, as in RFC-001 |

After each test with many guests, the counters and the holds together must equal the capacity again.

## 7. How We Build It

| Step | Pull request | What it adds |
| :--- | :--- | :--- |
| **4** | **1. Who is calling** | The app key, guests and their sessions |
| **4** | **2. Hold and release** | The tables, the API and the job, with the tests for many guests at once |
| **4** | **3. The screens** | H1 to H4, and the two changes to RFC-001. It ticks step 4 in the roadmap |
| **5** | **4. The payment simulator** | Charge, ask, cancel and refund |
| **5** | **5. Pay and recover** | The tables, `payOrder` and the rest of the job |
| **5** | **6. The screens** | P1 to P4. It ticks step 5, and this RFC becomes Implemented |

**Only one pull request at a time is ready to merge.** The next one stays a draft until it points at `main`.

**New components:** ticket stepper and order summary in step 4, text field and a choice between options in step 5.

**New libraries:** none.

## 8. Not in This Step
- **Sending the confirmation,** and a link that opens the order in another browser. That is step 6.
- **Fees, discount codes and numbered seats.** They are part of Phase 3.
- **Refunds because a concert is cancelled.** An organiser can cancel from Phase 3.
- **Cleaning up** unpaid orders and unused guests. We do that in step 8, when the demo data renews itself.
- **A limit on requests per visitor.** The security review before step 8 looks at it.
