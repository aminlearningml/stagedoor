# ADR-001: What We Build First, and for How Much Load

**Status:** Accepted

## The Question
*"We want a system to compete with Eventbrite"* doesn't say what to build, or how much load it must handle. We need both before we can choose the parts, the tech stack or the hosting.

The [brief](../brief/one-page-brief.md) says why we do this: to practise building a whole system. So we choose just enough product to practise on, and spend our attention on **maintainability** (how easy the system is to change) and **scalability** (how well it handles more load when we add resources).

## The Decision
1. **Scope:** big concerts, with the smallest buying flow that is complete.
2. **Load:** we start small and scale step by step. Every step needs a measurement that shows why.

## Scope

| | What it can do |
| :--- | :--- |
| **Organiser** | Creates a concert, puts it on sale and sees the sales. An API follows in Stage 2, together with MCP. |
| **Customer** | Finds a concert, picks tickets, has them held while paying (simulated), and gets them. |
| **Tickets** | Standing in Phase 2, numbered seats in Phase 3. At most 100,000 per concert and 10 per order. |

**Why standing comes first:** a standing area is one number that counts down, so it is the smaller build. Numbered seats also need a seat map and a hold on each seat.

**The invariant** (a rule that is true at every moment, under any load): **the same ticket is never sold twice, and we never sell more tickets than there are.** When the system is overloaded, a purchase may be slow or refused, but a confirmed purchase is always correct.

**Not now:** streaming a concert, each companion paying for their own ticket, and protection against bots. These are ideas for later.

## Load

### The Words

| Term | Meaning |
| :--- | :--- |
| **Throughput** | How much work the system completes per second. We count requests per second (RPS) and orders per second. |
| **Average and peak load** | The load spread evenly over a day, and the load at the busiest moment. |
| **Peak-to-average ratio** | Peak load divided by average load. |
| **Concurrent users** | People using the system at the same moment. This is not the same as RPS: someone who is reading a page sends no requests. |
| **Latency** | How long one request takes. **p95** is the time that 95% of the requests stay within. |
| **Error rate** | The share of requests that fail. |

### The Estimate
This is a back-of-the-envelope estimate: simple sums on assumptions, to find the right order of magnitude. The marketplace is made up, so **the inputs are assumptions, not measurements**.

| Step | Calculation | Result |
| :--- | :--- | :--- |
| Requests per day | 100,000 visits × 10 requests per visit | 1,000,000 |
| Average load | 1,000,000 ÷ 86,400 seconds in a day | about 12 RPS |
| Peak load | 12 RPS × a peak-to-average ratio of 10 | **120 RPS** |
| Spike | 10 × peak load | **1,200 RPS** |
| Orders for one concert | 100,000 tickets ÷ 2 per order | 50,000 |
| Order throughput in a rush | 50,000 orders ÷ 1,800 seconds (sold out in 30 minutes) | about 28 orders per second |

We count one request to our backend for each page a visitor opens. A real page may need more, so we correct this number once we can measure it.

**What it tells us:** in a rush, reads (people looking) far outnumber writes (people buying). Many of those writes also compete for the same tickets, which is called **contention**.

### The Targets

| Step | Load | How we test it | Target |
| :--- | :--- | :--- | :--- |
| **1. Normal** | 120 RPS | Load test: hold the expected peak | p95 latency under 500 ms, error rate under 1% |
| **2. Rush** | 1,200 RPS | Spike test: jump from normal to 10 times as much | The same, reached in the "sudden rush" lab |
| **3. Limit** | Rising | Breakpoint test: raise the load until a target is missed | None. We publish the highest load that still met the targets. |

The invariant holds in all three steps. The marketplace has to meet step 1. Steps 2 and 3 belong to the labs, where we also try a **virtual waiting room**: people wait in a queue, and enter at a rate the system can handle. We prefer waiting to errors, because it is a better experience.

**14 million stays on paper.** That is how many people were [reported in the queue](https://en.wikipedia.org/wiki/Taylor_Swift%E2%80%93Ticketmaster_controversy) for Taylor Swift tickets in 2022, possibly including bots. It is a number of concurrent users, not RPS. If each of them asked for their place in the queue every 30 seconds, that alone would be about 470,000 RPS. We can reason about that design, but we won't claim that we tested it.

## The Options for Load

| Option | For | Against |
| :--- | :--- | :--- |
| **A. Start small and scale step by step** (chosen) | Every piece of infrastructure has a measured reason. Something runs early. | Some parts get rebuilt. |
| **B. Design for 14 million from the start** | Less to rebuild later. | A lot of infrastructure before the first ticket is sold, all based on guesses. |
| **C. Build small and never scale** | The least work. | We learn nothing about scalability. |

**Why A:** we want to learn scalability and maintainability by starting from the code and expanding to the infrastructure. So we first make the code and its queries efficient. Only when a measurement shows that this isn't enough do we **scale up** (a bigger machine) or **scale out** (more machines).

## What Follows
- **Some parts will be rebuilt.** Clear boundaries between the parts must keep that cheap. That is a requirement for the next decision, about the parts.
- **The next decisions must allow scaling out later,** without paying for it now.
- **How much data we store is still open.** We estimate it when we choose the parts.
- **We look at this decision again** if a measurement shows that an assumption is far off.
