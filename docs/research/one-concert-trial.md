# Trial: How Fast Can One Concert Sell?

| | |
| :--- | :--- |
| **When** | 28 December 2026 |
| **On what** | PostgreSQL 16.16 on a cloud machine with 4 CPU cores, with the test program on the same machine |
| **Command** | `pgbench -n -f hold.sql -c 40 -j 4 -T 8`, and `-c 100` for 100 buyers. Each situation ran twice, for 8 seconds |
| **Test program** | Throwaway SQL. It is not in this repo, as our rules say for a trial |

PostgreSQL was at hand. This isn't a choice of database.

**What `hold.sql` does:** it holds two standing tickets in one transaction. It inserts an order, its item, a reservation and its item. Then it lowers the number of tickets left twice: for the ticket type, and for the area it belongs to. After each of these six steps it waits 1 ms, to imitate the network between the backend and the database.

| Situation | Orders held per second, in the two runs | Average time per order |
| :--- | :--- | :--- |
| One concert, 40 buyers at once | 291 and 257 | 137 and 156 ms |
| One concert, 100 buyers at once | 208 and 146 | 481 and 686 ms |
| 20 concerts, 40 buyers at once | 2,980 and 2,607 | 13 and 15 ms |

Afterwards, the number of tickets left matched the number of tickets held.

**What it tells us:** the buyers of one concert wait for each other. With 20 concerts, the same database held about ten times as many orders, so the database itself wasn't the limit.

**What it doesn't tell us:** how the whole system behaves. There was no backend, no web app and no payment, the runs were short, and the results differ between runs. The "sudden rush" lab measures it properly.
