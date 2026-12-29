# The Email Simulator

It stands in for an outside email provider ([ADR-002](../../docs/adr/002-parts-of-the-system.md)). No real email is sent. It accepts an email, delivers it to a demo inbox, and reports what happened ([RFC-003](../../docs/rfcs/003-confirmation-email.md)).

| Request | What it does |
| :--- | :--- |
| `PUT /emails/<id>` | Accepts an email: `{"to": "…@example.com", "subject": "…", "html": "…", "text": "…"}`. The same ID again changes nothing. Any other address gets a 400 |
| `GET /emails?id=…&id=…` | Gives the delivered emails with these IDs, at most 100. It leaves out an ID that it doesn't know, or whose email isn't delivered |

| Address | What happens |
| :--- | :--- |
| `bounce@example.com` | It bounces: it is never delivered |
| `slow@example.com` | It is delivered after a minute |
| Any other `@example.com` | It is delivered at once |

**Then it reports** `email.delivered` or `email.bounced` to the address in `REPORT_URL`, signed with `EMAIL_WEBHOOK_SECRET` as [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md) describes: `{"type": "email.delivered", "timestamp": "…", "data": {"emailId": "…"}}`. Without a yes, it tries again for a day, and waits longer each time.

It keeps its emails, and which reports are done, in the file that `EMAILS_FILE` names.

| To | Run, at the top of the repo |
| :--- | :--- |
| Start it | `docker compose up --build email-simulator` |
| Run all its checks | `./check.sh` |
