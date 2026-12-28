# Trial: Does Everything Fit on One Small Server?

| | |
| :--- | :--- |
| **When** | 28 December 2026 |
| **On what** | A cloud machine with 4 Intel or AMD cores, with limits set by Docker. The test program ran on the same machine |
| **Command** | `node load.mjs 120 10 mix`: 120 requests per second for 10 seconds. 90% open a concert page, and 10% place an order |
| **Code** | Throwaway code. It is not in this repo, as our rules say for a trial |

**These are rough indications.** The runs took 5 to 10 seconds. The web app had one simple page, built again for every request. The orders went straight to the backend, which was the one from our [tech stack trial](tech-stack-trial.md). The simulators only answered a health check.

## 1. How Much Processor Do the Web App and the Backend Need?
The database had one core and 1 GB of memory.

| Backend, cores | Web app, cores | Asked per second | Done per second | 95% within |
| :--- | :--- | :--- | :--- | :--- |
| 0.25 | 0.25 | 120 | 36 | 27 seconds |
| 0.5 | 0.5 | 120 | 88 and 105 | 6.2 and 3.3 seconds |
| 0.5 | 1 | 120 | 120 | 17 and 8 ms |
| 1 | 1 | 120 | 120 | 23 and 7 ms |

The first row ran right after a start at 20 requests per second. The others had 8 seconds to warm up.

**What it tells us:** building pages takes the most work, more than answering GraphQL.

## 2. Does Everything Fit Together?
The database, the backend, the worker, two simulators and the web app shared two cores and 700 MB of memory.

| Asked per second | Done per second | 95% within | Errors |
| :--- | :--- | :--- | :--- |
| 30 | 30 | 14 ms | 0 |
| 120, twice | 120 | 7 and 6 ms | 0 |

The web app used 273 MB, the backend 114 MB, the database 48 MB, and the other three 58 MB together. With files that Linux keeps in memory, the peak was 694 MB. Without visitors, everything together used 3.5% of one core.

Separately, and without any traffic, the collector Grafana Alloy used 41 MB.

**What it doesn't tell us:** how the real programs behave, how fast AWS's ARM server is, or what ECS uses. Phase 2 measures that.
