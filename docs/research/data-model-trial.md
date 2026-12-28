# Trial: Does the Data Model Hold Under Simultaneous Orders?

| | |
| :--- | :--- |
| **When** | 28 December 2026 |
| **On what** | PostgreSQL 16.16 on a cloud machine with 4 CPU cores, with the test program on the same machine |
| **Test program** | Throwaway Python and SQL, 50 connections at once. It is not in this repo, as our rules say for a trial. |

PostgreSQL was at hand. This isn't a choice of database. The tables for selling, paying and emailing had the names and statuses of [ADR-003](../adr/003-data-model.md). Three tests ran before we renamed them: the guests, the "sold out" problem, and the counter against rows.

## Correctness

| What we tried | Result |
| :--- | :--- |
| 1,500 orders for 1 to 3 tickets each of two ticket types, with 1,000 tickets per type | 503 orders placed, 997 refused. No type was oversold. |
| 200 orders for the last 400 tickets, each sent 5 times | 200 orders placed. Every retry found the original order. |
| Confirming and releasing the same hold at once, for 1,000 orders | One of the two won, every time. Exactly the confirmed orders got tickets and an email. |
| A crash halfway through confirming | No tickets and no email were left behind. The retry created both once. |
| A concert cancelled while 300 orders were being confirmed and 600 new ones arrived | No confirmed reservation, valid ticket or open hold remained. No ticket disagreed with its reservation. |
| 50 refunds of one payment at once | 1 refund |
| 20 email workers at once, with 921 emails waiting | Each email was picked up once |
| The same provider event 20 times, and one reset link 20 times | Each counted once |
| Two guests and an account with the same address | Allowed. A guest who then signs up with that address is refused. |

## Roles and Permissions

| What we tried | Result |
| :--- | :--- |
| Eight questions such as "may staff cancel this concert?", for an owner, staff, an admin, a customer and a guest | All eight answers were right |
| Giving a platform role to a user of an organiser, in three ways | The database refused all three |
| A disabled admin, and a user whose role was removed | Both lost their rights at once |
| A new role, "finance", that may only see the sales | It worked with new rows only |

## What Can Change After the Sale

| What we tried | Result |
| :--- | :--- |
| Paying and expiring the same hold at once, for 600 orders | One of the two won, every time. The order always agreed with its reservation. |
| Lowering the total below the number of tickets taken | The database refused it. Lowering it to exactly that number worked. |
| 20 colleagues changing the same version of a concert at once | 1 change accepted |
| A crash while emailing 4,500 paid orders about a new date, then two workers at once | Each order got exactly one email. The next change sent one more to each. |
| A password reset behind 50,000 waiting emails | It was in the first batch of 10 |
| An email worker that crashed with 10 emails | Nobody else took them at first. After the waiting time, all 10 were picked up again. |
| Sending an email again | Refused with the same key. It worked as a new email that points to the first. |
| An order that costs nothing | Confirmed without a payment. The database refused a payment of zero. |
| 1,000 customers sending an order twice with a code that works 100 times, while some orders expired | The code was used exactly 100 times. A retry never counted twice, and an expired order gave its use back. No deadlocks. |
| A discount larger than the price | The order cost zero, never less |

These tests used smaller versions of the tables, with only the columns that matter here.

## Two Problems We Found

| Problem | How often | Fix |
| :--- | :--- | :--- |
| A retry heard "sold out" while that customer had the tickets | 224 of 800 retries | Save the order first, and lower the stock last |
| Orders with two ticket types blocked each other (a deadlock) | 82 of 100 orders | Lower the stock in a fixed order of ticket types. After that, none of 1,500. |

## A Counter or a Row per Ticket?
Each transaction held 2 tickets out of 100,000. We ran every case three times for 4 seconds with `pgbench`, and give the lowest and highest.

| Simultaneous buyers | Counter | Row per ticket |
| :--- | :--- | :--- |
| 1 | 1,986 to 2,087 holds per second | 720 to 788 holds per second |
| 20 | 1,113 to 1,278 holds per second | 1,639 to 1,679 holds per second |

With one buyer the counter is faster. With 20, the rows are faster, because buyers no longer wait for the same row. Both are far above the 28 orders per second we expect in a rush ([ADR-001](../adr/001-first-scope-and-load.md)).

**What this doesn't tell us:** these are short runs of only the hold, without a network, a web server or payments. The real marketplace will be slower. The "sudden rush" lab measures that.
