---
name: design-step
description: How to turn a goal of the Owner into an RFC that is ready to build. Use before writing or changing an RFC, and before asking the Owner questions about a new feature.
---
# Design a Step

The Owner takes part at three moments: the goal, the approval of the design, and the result. Between those moments, Claude works alone and shows what it did. So a design must be complete before the code starts.

## 1. Clarify the goal
Read the roadmap step and its ADRs first. Then ask all questions in one list, with a recommendation, its reason and its weak spot. Ask only what the Owner decides:

| The Owner decides | Claude decides, and lists it |
| :--- | :--- |
| Goals and features, and what we leave out | Everything else inside the approved design |
| Architecture, the stack and other foundations | Names and files, by the conventions |
| Security, and who may do what | How a rule is coded and tested |
| Cost, accounts and keys | Small limits that are easy to change |

Not sure? It is the Owner's.

## 2. Write the RFC
**The first part is for the Owner.** It fits on one page: the goal, the user stories, a drawing of the flow, and the choices with their weak spots. The rest is for the coder, the tester and the reviewer.

**An RFC is ready to build when it has:**

- [ ] every user story, with what the user sees when it works and when it fails
- [ ] the exact change to `schema.graphql`: types, inputs, and which value can be `null`
- [ ] every new error code, and when it happens
- [ ] the tables, their fields, and the rules that the database guards
- [ ] every status, and what moves it to the next one
- [ ] what each screen needs from the API, with the name of the field
- [ ] each risk with its test, and the level of that test ([ADR-010](../../../docs/adr/010-tests-and-requests.md))
- [ ] everything it needs from outside: websites, libraries, accounts and keys
- [ ] the pull requests, and which work can happen at the same time
- [ ] no open questions

## 3. Check it before the Owner reads it
Start the `reviewer` with the path of the RFC, and say that it is a design. Fix its problems. A mistake costs least here.

## 4. Ask for approval
Open a pull request. Its text has the first part of the RFC, what the reviewer found, and what changed because of it.

**Keep two Approved designs ready** ahead of the code, so the coder always has a next step. Not more, because each step can change what the next one needs.
