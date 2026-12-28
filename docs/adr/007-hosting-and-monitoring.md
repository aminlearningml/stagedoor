# ADR-007: Where It Runs and How We Watch It

**Status:** Proposed

## The Question
[ADR-006](006-tech-stack.md) chose the containers. Where do they run, how does a new version get there, and how do we know that everything works?

The marketplace is made up, so few real visitors will come. But [ADR-001](001-first-scope-and-load.md) also asks us to test 120 requests per second, and later 1,200. Those are two different needs, so we answer them separately.

## The Decision

| | Choice |
| :--- | :--- |
| **Always online** | One small server at AWS, with every container and the database on it |
| **Load tests** | Bigger servers that we rent for a few hours and then remove |
| **Running the containers** | Amazon ECS, on our own server |
| **Describing the setup** | Terraform |
| **Releasing** | The Owner presses a button on GitHub and approves it |
| **Watching it** | Grafana Cloud, fed through OpenTelemetry |

```
Visitor
   |  HTTPS
CloudFront     (keeps public pages for a few seconds)
   |
One server     [ web | backend | worker | payment simulator | email simulator ]
   |           [ PostgreSQL ] [ collector ]
   |                 |              |
   |            every night     metrics, logs, traces
   |                 |              |
   |                 S3        Grafana Cloud  ---- opens the site every minute
```

**S3** is AWS's storage for files. The **collector** gathers measurements on the server and sends them on.

## Why Not More, and Why Not Less?

| Option | For | Against |
| :--- | :--- | :--- |
| **A. One small AWS server, and rented ones for tests** (chosen) | We pay for power only while we use it. The same setup grows when a measurement asks for it | If the server breaks, the site is down until we start a new one |
| **B. AWS runs the containers and the database** (Fargate, a load balancer and RDS) | No server to look after, a release without a gap, and the database can go back to any minute | Many times the cost, for power that few visitors would use |
| **C. One server outside AWS,** such as Hetzner | A simple bill | We wouldn't practise AWS, and load tests would need a second setup |
| **D. Functions that sleep when nobody visits** (Lambda) | Costs almost nothing without visitors | The worker of ADR-006 never sleeps, and the first visitor waits |

**Why A:** ADR-001 says that we start small, and add infrastructure when a measurement shows that we need it.

**Does it fit?** In [a small trial](../research/hosting-trial.md), the database and simple versions of our programs shared 700 MB of memory and two processor cores. They answered 120 requests per second, 95% of them within 7 ms. The server has 2 GB and two cores, which may use full speed only for a limited time. The marketplace itself is not built yet, so we measure again in Phase 2.

## The Server
- **Type:** `t4g.small`, in the AWS region Stockholm. That is where AWS puts new accounts from the Netherlands if they use its simple sign-up. The server has an ARM processor, so we build our images for ARM.
- **ECS** starts the containers, restarts one that crashes, and gives each its secrets. It costs nothing on a server of our own.
- **Only CloudFront reaches the web app.** The firewall refuses everybody else, and nothing else is open. There is no SSH. For maintenance, AWS Session Manager opens a connection that is logged.
- **The database** listens only to our own containers, and keeps its data on a disk that survives a new server.
- **Secrets** are in AWS Parameter Store. They are never in the repo, an image or a log.
- **The address** starts as a free one from CloudFront, with HTTPS. An own domain can be added without changing the design.

## Backups
- **Every night** we copy the whole database to S3, and also before each change to the tables. We keep 14 copies.
- **Every copy is tested at once:** we restore it into an empty database, count its rows, and throw that database away. A backup that was never restored is only a hope.
- **What we can lose:** up to one day of made-up orders. Going back to any minute would need a managed database, or copying every change.

## From Code to Online

1. A pull request passes the checks, and the Owner merges it. **Nothing goes online,** as rule W7 says.
2. GitHub builds the images once, runs the checks on them, and stores them under the ID of that commit.
3. The Owner tries exactly those images on their own computer.
4. The Owner presses **Release** on GitHub, chooses the version, and approves it.
5. GitHub copies the database, changes the tables, and tells ECS to start the new version.
6. A test buys one ticket for a test concert that visitors can't see. If a container doesn't become healthy, ECS puts the previous version back.

**No AWS key is stored at GitHub.** AWS trusts only this repo and its protected `production` environment, and hands out access that ends within an hour. This is called OpenID Connect.

**Going back** means releasing the previous version. That works only if the old code understands the new tables. So we never rename or remove a column in one step: first we add the new one, and we remove the old one in a later release.

**A release has a short gap.** With one server, the old container stops before the new one starts. CloudFront can still show public pages, but a purchase fails for some seconds and can be tried again, thanks to [ADR-004](004-idempotent-purchases.md).

## Load Tests
- **One command builds a separate copy** of the setup on bigger servers, with its own database and made-up data. Another server sends the requests with k6. The live site is never tested this way.
- **It removes itself.** The run ends with removing everything. If that fails, the servers shut down and delete themselves after three hours.
- **Normal load** runs on the same type of server as the live site, because that is what we make a promise about. **The rush** runs on bigger ones.
- **The same setup can grow,** each step only when a measurement asks for it:

| What we add | How |
| :--- | :--- |
| Saved pages | CloudFront keeps public pages for a few seconds |
| More copies of the web app and the backend | A load balancer and more servers, with the same containers |
| A bigger database | A server of its own, or RDS |
| The waiting room of [ADR-005](005-later-modules-and-waiting-room.md) | A separate container with its own storage, on its own server |

## How We Watch It

| Question | What we measure |
| :--- | :--- |
| **Can visitors reach it?** | Grafana opens the site every minute, from two places outside AWS |
| **Is it fast?** | p95 latency, for the web app and for each GraphQL operation |
| **Does it fail?** | The share of requests with an error. GraphQL often answers 200, so we count its error codes, and only `internal` is our fault |
| **Is the business right?** | Orders placed, paid and refunded. Payments that stay open too long. Tickets sold compared with tickets that exist |
| **Is the work done?** | How long the oldest job waits, and failed emails |
| **Is the server healthy?** | Memory, disk, processor, and the age of the last good backup |

- **A trace** follows one purchase through the web app, the backend, the database and the simulators, so we see which step was slow.
- **Logs** follow our [conventions](../conventions.md#5-files-and-code): JSON, only IDs, never names or tokens.
- **Dashboards and alerts are code** in the repo, like the servers.
- **An alert is an email to the Owner,** and only for something that needs action: the site can't be reached, more than 1% errors, p95 above 500 ms, a stuck payment or job, a nearly full disk, or a missing backup. With few visitors one error is already more than 1%, so that alert also needs a minimum number of requests.

### Which Numbers Prove ADR-001?
The test program measures p95 and the error rate from the outside, as a visitor would. After each run, a query checks the invariant: no ticket sold twice, and never more sold than there are.

Grafana Cloud keeps data for 14 days on its free plan. So each test saves its results, its command, the version and the type of server in `docs/research/`. That is what a post links to, as rule S2 asks.

**We don't claim uptime yet.** We publish what the check from outside saw, with its dates.

## Keeping the Cost Down
- **The limit is the Owner's, and is set in AWS,** not in this repo. AWS warns by email well before it is reached. If the account offers a hard limit, AWS pauses everything there, and keeps the data.
- **One command switches the site off,** and keeps the database and its backups.
- **What people forget to count,** at AWS's prices for Stockholm on 28 December 2026, without VAT:

| | Per month | What we do |
| :--- | :--- | :--- |
| NAT gateway (lets private servers reach the internet) | $34, plus the traffic | We don't use one |
| Load balancer | $17, plus the traffic | Only in a load test |
| Public IPv4 address | $3.65 each | One |
| Our own metrics in CloudWatch | $0.30 each after the first ones | We use Grafana Cloud |
| Smallest managed PostgreSQL, with 20 GB | $14 | On our own server |

- **The server type is [free until the end of 2027](https://aws.amazon.com/ec2/faqs/),** for every AWS customer. We look at this again before then.

## Who Can Reach What

| | Test copy | Grafana | Release | AWS |
| :--- | :--- | :--- | :--- | :--- |
| **Owner** | Everything | Everything | Starts and approves | Everything, with a second sign-in step |
| **Claude** | Everything | Only reading | Never | No access |
| **GitHub** | Runs the checks | Updates dashboards | Carries it out | Only what a release or a load test needs |

The **test copy** is the whole system in containers, on the Owner's computer or on Claude's. So both can test at any time, without touching the live site.

**One part is a promise.** Claude works through the Owner's GitHub account, so GitHub can't stop it from pressing Release. Claude never starts or approves a release or a load test. This is the same limit as rule W8 in the [glossary](../glossary.md).

## The Other Choices

| We chose | Because | Instead of | What it costs |
| :--- | :--- | :--- | :--- |
| **ECS** | Restarts, health checks and rollback are built in, and a load test can use the same setup | **Docker Compose:** the same tool as on our computers, but we'd write those parts ourselves. **Kubernetes:** very common in big companies, but AWS charges $73 a month for each cluster | We learn an AWS product that exists nowhere else |
| **Terraform** | One language for AWS and Grafana. A load test is the same code with bigger numbers | **AWS CDK:** TypeScript like the rest, but made for AWS only | A new language, and a file with the current state that we must keep safe in S3 |
| **Grafana Cloud** | Metrics, logs, traces, alerts and the check from outside in one place, which keeps working when our server is down | **CloudWatch:** already there, but charges per metric. **Our own Grafana:** no limits, but it goes down together with the server | A second company, and 14 days of history |
| **OpenTelemetry** | An open standard, so we can change to another product without changing our code | **A product's own library:** less setup, but it ties us to that product | One more container on the server |

## What Follows
- **Phase 2 builds this in small steps:** first the containers on our own computers, then the server, then the release button. The Owner creates the AWS account and does every step there.
- **We must still try:** the memory with the real programs, ECS and the collector together, and a private connection from CloudFront to the server. If that connection isn't possible, the firewall lets in only CloudFront's addresses, over HTTPS.
- **`docs/ops/`** gets the steps to release, go back, restore a backup and switch off. We try each one before the site goes online.
- **We look at this decision again when:**

| What we see | What we consider |
| :--- | :--- |
| Memory or processor is short on a normal day | A bigger server |
| Losing a day of data, or the gap in a release, becomes a problem | RDS, or a load balancer with a second server |
| The free server ends, at the end of 2027 | A smaller server, or paying for this one |
