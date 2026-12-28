# Stagedoor: From One Vague Request to a Working System

> Merging this page means the Owner agrees with every line in it. The [glossary](../glossary.md) explains our words, and what wins when two pages disagree.

**In one line:** a ticketing marketplace that starts from *"We want a system to compete with Eventbrite"* and shows every step from that request to a running, measured system.

## Why It Exists
1. **To practise MCP** (Model Context Protocol, a standard way for AI apps to use other systems) by adding all three of its parts to a real codebase.
2. **To practise building a whole system in the open:** system design, decision making, code quality and review. The thinking has to be as visible as the code.

## Who It Is For
- **The Owner,** who learns by making every decision and being able to explain it.
- **Anyone curious** about how a system gets from a vague request to something that runs, and why each choice was made.

## What We Build
| Part | What it is |
| :--- | :--- |
| **Marketplace** | Two sides. Customers find and buy tickets. Organisers offer them through dashboards or an API. |
| **MCP** | A **server** that offers the marketplace's tools and data, a **host** (the AI app a person uses), and the **client** inside the host that connects the two. |
| **Labs** | Common problems, such as slow search or a sudden rush, and possible new features. Visitors can move between them and play with each one. They stay apart from the marketplace. |
| **Posts** | A blog-like showcase next to the marketplace: what was done, the options, the decision and the results in concrete numbers. |

Deploying and monitoring the system are part of the work, not an afterthought.

**How MCP arrives:** the marketplace works without it first. Then we add MCP the way a team would add it to a codebase it already has, and show what was hard.

## How We Get There
- **The tech stack is an outcome.** We go from the request to requirements, then to compared options, then to a choice. This page doesn't name a stack.
- **One thing at a time.** Labs are added one by one, so learning isn't spread over many half-finished parts.

## How We Know It Works
- A visitor can try the marketplace and every lab without signing up.
- A visitor can follow any big choice back to its options and its reason.
- A visitor can repeat any measurement we publish. Some need simulated visitors or load, and we say so.
- The Owner can explain every part without help.

## What We Will Not Claim
- **Not a real ticket shop.** Events are made up, payments are only simulated, and no real ticket is sold.
- **Not a real rival to Eventbrite.** That request is the starting point for the design, not a business plan.
- **No uptime from a load test.** A test can show how many requests failed during a rush, such as 10 times the normal load when a Taylor Swift concert goes on sale. "Five nines" of uptime needs months of watching a live system.
- **No simulated traffic shown as real.** Made-up data and visitors are always called that.
- **Not built by one person alone.** Claude researches, drafts, builds and reviews. The Owner decides, approves and merges.
