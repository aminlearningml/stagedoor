# ADR-004: How a Retry Never Charges or Issues Twice

**Status:** Proposed

## The Question
A purchase crosses a network and three steps, and each of them can fail halfway. The customer clicks twice, a response gets lost, or the backend crashes. Then something tries again. How do we make sure that a second try never holds, charges or issues twice?

An operation is **idempotent** when doing it twice has the same effect as doing it once.

This builds on two decisions. ADR-002 (the parts of the system) splits a purchase into three steps: hold, pay, confirm. ADR-003 (the data model) defines the tables, statuses and constraints that we rely on here.

## The Decision
We start with the common approach, and change it only if a problem asks for it.

| | Moment | What makes it idempotent |
| :--- | :--- | :--- |
| **1** | Recognise a retry | The browser creates one random **idempotency key** per checkout |
| **2** | Place the order | The key is stored on the order, and the database accepts it once per user |
| **3** | Hold the tickets | The order and its hold are created in one transaction |
| **4** | Pay | The ID of the payment attempt is saved first, and is its key at the payment simulator |
| **5** | Issue the tickets | A hold can go from "held" to "confirmed" only once |
| **6** | Recover from a crash | A background job finishes every payment that is still open |

**The database enforces it, not a check in our code.** Code that first looks whether something exists, and then creates it, has a gap in between. Two retries that arrive together can both see "nothing yet". This is called a **race condition**.

## Step 1: Place the Order

**The key**
- The browser creates it when checkout starts, not on each click. It keeps the key through retries and a page refresh.
- The key counts per user, so a retry can only return the user's own order.
- A guest gets a user and a session before the order is sent. The order request itself never creates a user, because then a retry could come from a second guest and count as new.
- A known key with the same content returns the existing order, in its current state. With different content, it is refused.

**The transaction** has a fixed order:
1. Insert the order with its key. A retry stops here, and gets the existing order.
2. Insert the hold.
3. Reduce the stock last, one ticket type after the other, sorted by their ID. If there aren't enough tickets, everything is rolled back.

Checking the stock first would tell a retry "sold out" when it already holds the last tickets. Without the sorting, two orders with the same ticket types can wait for each other forever, which is called a **deadlock**.

After "sold out", nothing is stored, the key included. So the customer can try again.

```
Browser  -- key K, 2 tickets -->  Backend creates order 17 and its hold
Browser  <-------- X ----------   the response is lost
Browser  -- key K, 2 tickets -->  Backend finds K and creates nothing
Browser  <----- order 17 ------   2 tickets held, not 4
```

## Step 2: Pay
- We save a payment attempt as "open" before we call the simulator. Its ID is the idempotency key, so the simulator charges it once, however often we ask.
- **A timeout means unknown, not failed.** We ask again with the same ID.
- Only a definite "declined" allows a new attempt, with a new ID. An order has at most one attempt that is open or paid.

## Step 3: Issue the Tickets
One transaction changes the hold from "held" to "confirmed", creates the tickets, marks the payment and the order as paid, and saves the confirmation email. The change happens only if the hold is still "held". When two processes try at the same time, the database lets one succeed.

If the change finds no held hold, there are two cases:
- **Already confirmed:** the work is done, so we do nothing.
- **Released:** the payment came too late, so we refund it in full. The refund has its own ID as its key, so it also happens once.

**The status decides, not the clock.** Tickets stay reserved until a hold is released, so a payment that succeeds just after the expiry time can still get them. The expiry time only tells the background job which holds to release.

## After a Crash
A background job looks for payment attempts that have been open for too long, and asks the simulator about each ID:

| Simulator's answer | What the job does |
| :--- | :--- |
| **Paid** | Runs step 3, which issues the tickets or starts a refund |
| **Declined** | Closes the attempt, so the customer can try again |
| **Never received** | Cancels the ID at the simulator, so that a late request can't charge, and closes the attempt |

It also repeats refunds that are still open, with the same ID. The job can run twice without harm, because everything it does is idempotent.

```
Backend    saves attempt P1 as "open"
Simulator  charges P1
Backend    crashes before it issues the tickets
Job        finds P1 open, asks the simulator: "paid"
Job        confirms the hold and issues 2 tickets, once
```

## The Options

| Choice | We chose | Instead of | What our choice costs |
| :--- | :--- | :--- | :--- |
| **Recognise a retry** | A key from the browser | **Comparing the content,** such as the same concert within five minutes: needs no key, but can't tell a retry from a second order | The frontend must keep the key correctly. A new key per click protects nothing |
| **Store the key** | On the order | **A separate table with saved responses:** works for any endpoint and repeats the exact answer, but adds a table and a cleanup job | Only placing an order is covered. Another endpoint needs its own solution |
| **Order and hold** | One transaction | **One transaction per module:** easier to split later, but a crash can leave an order without a hold | Orders and Inventory are tied together more. One hold per order keeps a later split possible |
| **Pay once** | An ID saved before the call | **Checking first if the order was paid:** simpler, but it has the race condition above | One more write before each payment |
| **Issue once** | A conditional update | **Locking the hold, then checking it:** also correct, but takes an extra step and can keep others waiting longer | We have to find out why an update changed nothing |
| **Recover** | A background job that asks | **A webhook,** where the simulator calls us: faster, but it can get lost, so we would still need the job | After a crash, a customer waits until the job's next run |

## What Follows
- **The payment simulator must support this.** It accepts our ID as a key, answers what happened to an ID, and can cancel an ID that it never received.
- **We test the failures, not only the normal purchase:** a double click, a lost response, a timeout, two confirms at once, and a crash after the payment.
- **The RFC of the buying flow decides the numbers,** such as how long a hold lasts and how often the job runs.
- **We look at this decision again** when a second endpoint needs keys, when waiting for the job takes too long, or when a module is split off.
