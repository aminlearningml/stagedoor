---
name: design-step
description: How to turn a goal of the Owner into a design that is ready to build. Use for a large part (a new capability, or a change to architecture, data, security or cost), before asking the Owner about it, and before writing or changing an RFC.
---
# Design a Large Part

A small change needs none of this: use [`build-step`](../build-step/SKILL.md). The design runs on Opus.

## 1. Intention
As a business analyst, write half a page for the Owner:

- the goal, and who needs it
- one real example
- what is not included
- at most 3 questions, each with a recommendation, its reason and its weak spot

Unclear? Ask with an example. Don't guess. For a screen, the Owner approves a picture before any code.

| The Owner decides | Claude decides, and shows it |
| :--- | :--- |
| Goals, features, architecture, foundation, security and cost | Everything else |

## 2. Write the RFC
**The first part is for the Owner** and fits on one page: the intention, the user stories, a drawing of the flow and the choices. The rest is for the coder and the reviewer. It is ready to build when it has:

- [ ] every user story, with what the user sees when it works and when it fails
- [ ] the exact change to `schema.graphql`, and every new error code
- [ ] the tables, their fields, the rules that the database guards, and what moves each status
- [ ] what each screen needs from the API
- [ ] each risk with its test, and the level of that test ([ADR-010](../../../docs/adr/010-tests-and-requests.md))
- [ ] everything it needs from outside: websites, libraries, accounts and keys
- [ ] no open questions

## 3. Challenge it once
Start the `reviewer` with the path of the RFC, and say that it is a design. It asks, as system architect and senior software engineer: Is it needed now? Is the order right, with the foundation first? Is there a cheaper way? What will we throw away later?

**An older plan is not an instruction.** Before work starts from an older roadmap step, RFC or list, challenge it the same way, and say if it must change or go.

## 4. Ask for approval
Open a pull request with the RFC. Show the Owner only the objections and your recommendation.
