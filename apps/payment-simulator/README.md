# The Payment Simulator

It stands in for an outside payment provider ([ADR-002](../../docs/adr/002-parts-of-the-system.md)). No real money moves. The caller chooses the ID, so asking twice never pays twice ([ADR-004](../../docs/adr/004-idempotent-purchases.md)).

| Request | What it does |
| :--- | :--- |
| `PUT /payments/<id>` | Pays: `{"amountInCents": 5000, "priceCurrency": "EUR", "outcome": "succeed"}`. The outcome can also be `decline`, or `loseAnswer`: then it pays, but never answers |
| `GET /payments/<id>` | Says what happened: `paid`, `declined` or `cancelled`. 404 means that it never received this ID |
| `POST /payments/<id>/cancel` | Makes sure that an ID it never received can't pay later. A known ID keeps its answer |
| `PUT /refunds/<id>` | Refunds: `{"paymentId": "…", "amountInCents": 5000}`. The answer is `complete` or `failed` |

A known ID with another amount, currency or payment gets a 409. That says nothing about the first request: it may have paid.

It keeps what it did in the file that `PAYMENTS_FILE` names, one line per payment or refund.

| To | Run, at the top of the repo |
| :--- | :--- |
| Start it | `docker compose up --build payment-simulator` |
| Run all its checks | `./check.sh` |
