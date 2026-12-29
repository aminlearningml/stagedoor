# Journeys in a Browser

Playwright tests that cross the apps ([ADR-006](../docs/adr/006-tech-stack.md)). `./check.sh` starts everything and runs them.

A test belongs here only when it needs a browser: one journey per user story, a phone, only a keyboard, axe, a cookie, a double click, two tabs, a lost answer or a page without scripts ([ADR-010](../docs/adr/010-tests-and-requests.md)). Words, dates, statuses and access are tested in `apps/web/test`, without a browser, and rules in `apps/backend/test`.

The tests run at the same time, against one database. So each test is a guest of its own, and never changes a concert or its tickets.
