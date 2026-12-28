# ADR-004: How a Retry Never Charges or Issues Twice

**Status:** Proposed

## The Question
A purchase crosses a network and three steps, and each of them can fail halfway. The customer clicks twice, a response gets lost, or the backend crashes. Then something tries again. How do we make sure that a second try never holds, charges or issues twice?

An operation is **idempotent** when doing it twice has the same effect as doing it once.

This builds on two decisions. [ADR-002](002-parts-of-the-system.md) splits a purchase into three steps: hold, pay, confirm. [ADR-003](003-data-model.md) (the data model) defines the tables, statuses and constraints that we rely on here. Words in `code style` are its names. A **hold** is a reservation with the status `hold`.

## The Decision
We start with the common approach, and change it only if a problem asks for it.

| | Moment | What makes it idempotent |
| :--- | :--- | :--- |
| **1** | Recognise a retry | The browser creates one random **idempotency key** per checkout |
| **2** | Place the order | The key is stored on the order, and the database accepts it once per customer |
| **3** | Hold the tickets | The order and its hold are created in one transaction |
| **4** | Pay | The ID of the payment attempt is saved first, and is its key at the payment simulator |
| **5** | Issue the tickets | A reservation can go from `hold` to `confirmed` only once |
| **6** | Recover from a crash | A background job finishes every payment that is still open |

**The database enforces it, not a check in our code.** Code that first looks whether something exists, and then creates it, has a gap in between. Two retries that arrive together can both see "nothing yet". This is called a **race condition**.

## Step 1: Place the Order

**The key**
- The browser creates it when checkout starts, not on each click. It keeps the key through retries and a page refresh.
- The key counts per customer, so a retry can only return that customer's own order.
- A guest gets a user and a session before the order is sent. The order request itself never creates a user, because then a retry could come from a second guest and count as new.
- A known key with the same content returns the existing order, in its current state. With different content, it is refused. We compare a fingerprint of the content, the `requestHash`.

**Look for the key first.** Checks that are only for a new order come after that, such as whether sales are still open, or the pass of the waiting room (ADR-005). Otherwise a customer who retries could be refused, although their order exists. When two requests arrive together, both can miss the key, and then the database accepts only one.

**The transaction** has a fixed order:
1. Insert the order with its key. A retry stops here, and gets the existing order.
2. Insert the hold.
3. Lower the stock last, for each ticket type in a fixed order. ADR-003 explains why this order matters.

If there aren't enough tickets, everything is rolled back, including the key. So the customer can try again.

If the hold expired in the meantime, a retry gets an order with the status `expired`. The browser then starts a new checkout, with a new key.

```
Browser  -- key K, 2 tickets -->  Backend creates order 17 and its hold
Browser  <-------- X ----------   the response is lost
Browser  -- key K, 2 tickets -->  Backend finds K and creates nothing
Browser  <----- order 17 ------   2 tickets held, not 4
```

## Step 2: Pay
- We save a payment attempt as `open` before we call the simulator. Its ID is the idempotency key, so the simulator charges it once, however often we ask.
- We start an attempt only while the reservation is still `hold`.
- **A timeout means unknown, not failed.** The attempt stays `open`, and we ask again with the same ID.
- Only a definite answer, `declined` or `cancelled`, allows a new attempt, with a new ID. An order has at most one attempt that is `open` or `complete`.

## Step 3: Issue the Tickets
One transaction does all of this:
- changes the reservation from `hold` to `confirmed`
- creates the tickets
- marks the payment as `complete` and the order as `paid`
- saves the confirmation message

It happens only if the reservation is still `hold`. When two processes try at the same time, the database lets one succeed.

If the reservation has another status, that status tells us what to do:
- **`confirmed`:** the work is done, so we do nothing.
- **`released`:** the payment came too late. In one transaction, we mark the payment as `complete` and save a refund of the full amount.

**The status decides, not the clock.** Tickets stay reserved until the status is `released`, so a payment that succeeds just after the expiry time can still get them. The expiry time only tells a background job which holds to release.

**No payment is missed when a concert is cancelled.** The cancellation first stops the sales, then releases the holds, and only then refunds. Each payment is in one of two groups:
- **`complete`, with a `confirmed` reservation:** the cancellation finds the payment and refunds it.
- **Still `open`:** the cancellation released its hold. If we learn later that the customer was charged, we find `released`, and refund.

## The Locks
Steps that change the same order **lock its row first**, and then its payment, its reservation and the stock, always in that order. So they wait for each other, and can't end up in a deadlock. The lock keeps that order, and the conditional update of step 3 still guards the tickets if some code forgets the lock. No lock stays open while we wait for the payment simulator.

## After a Crash
A background job looks for payment attempts that have been `open` for too long, and asks the simulator about each ID:

| Simulator's answer | What the job does |
| :--- | :--- |
| **Paid** | Runs step 3, which issues the tickets or starts a refund |
| **Declined** | Marks the attempt as `declined`, so the customer can try again |
| **Never received** | Cancels the ID at the simulator, so that a late request can't charge, and marks the attempt as `cancelled`. If the payment got in just before that, the job uses its result |

If the backend crashes before a payment attempt is saved, nothing was charged. The hold expires, and its tickets are released.

**Refunds follow the same rule as payments.** The key of a refund is its ID and the number of the attempt. The job repeats a refund that is still `open` with the same key. After a definite `failed`, it opens the refund again with the next number, because the provider may keep giving its stored answer to the old key.

The job can run twice without harm, because everything it does is idempotent.

```
Backend    saves attempt P1 as open
Simulator  charges P1
Backend    crashes before it issues the tickets
Job        finds P1 still open, asks the simulator: "paid"
Job        confirms the hold and issues 2 tickets, once
```

## The Options

| Choice | We chose | Instead of | What our choice costs |
| :--- | :--- | :--- | :--- |
| **Recognise a retry** | A key from the browser | **Comparing the content,** such as the same concert within five minutes: needs no key, but can't tell a retry from a second order | The frontend must keep the key correctly. A new key per click protects nothing |
| **Store the key** | On the order, unique per `customerId` | **A separate table with saved responses:** works for any endpoint and repeats the exact answer, but adds a table and a cleanup job | Only placing an order is covered. Another endpoint needs its own solution |
| **Order and hold** | One transaction | **One transaction per module:** easier to split later, but a crash can leave an order without a hold | Orders and Inventory are tied together more. One hold per order keeps a later split possible |
| **Pay once** | An ID saved before the call | **Checking first if the order was paid:** simpler, but it has the race condition above | One more write before each payment |
| **Issue once** | A conditional update of the status, after locking the order | **Only a lock, then a check in our code:** also correct, but only if no code ever forgets the lock | We have to find out why an update changed nothing |
| **Recover** | A background job that asks | **A webhook,** where the simulator calls us: faster, but it can get lost, so we would still need the job | After a crash, a customer waits until the job's next run |

## What Follows
- **The payment simulator must support this.** It accepts our ID as a key, answers what happened to an ID, and can cancel an ID that it never received.
- **We test the failures, not only the normal purchase:** a double click, a lost response, a timeout, two confirms at once, a payment after the hold was released, and a crash after the payment.
- **The RFC of the buying flow decides the numbers,** such as how long a hold lasts and how often the job runs.
- **We look at this decision again** when a second endpoint needs keys, when waiting for the job takes too long, or when a module is split off.
