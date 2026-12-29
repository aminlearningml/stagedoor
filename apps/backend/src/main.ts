import { required } from "./config.ts";
import { connectDatabase } from "./database.ts";
import { connectEmailSimulator } from "./email-simulator.ts";
import { answersHealth } from "./health.ts";
import { readKnownQueries } from "./known-queries.ts";
import { openJobSender } from "./jobs.ts";
import { log } from "./log.ts";
import { connectPaymentSimulator } from "./payment-simulator.ts";
import { createServer } from "./server.ts";

const databaseUrl = required("DATABASE_URL");
const database = connectDatabase(databaseUrl);
const workerUrl = required("WORKER_URL");
const paymentUrl = required("PAYMENT_SIMULATOR_URL");
const emailUrl = required("EMAIL_SIMULATOR_URL");
const queriesFile = process.env["KNOWN_QUERIES_FILE"];

const jobs = await openJobSender(databaseUrl, ["sendMessage"]);

const app = await createServer({
  appKey: required("WEB_APP_KEY"),
  db: database.db,
  emails: connectEmailSimulator(emailUrl),
  emailWebhookSecret: required("EMAIL_WEBHOOK_SECRET"),
  sendSoon: jobs.sender("sendMessage"),
  payments: connectPaymentSimulator(paymentUrl),
  checks: {
    database: () => database.ping(),
    worker: () => answersHealth(workerUrl),
    paymentSimulator: () => answersHealth(paymentUrl),
    emailSimulator: () => answersHealth(emailUrl),
  },
  // Without the list, the backend refuses every query.
  knownQueries: queriesFile ? readKnownQueries(queriesFile) : {},
});
const server = app.listen(4000, (error) => {
  if (error) throw error;
  log("info", "backend is listening", { port: 4000 });
});

process.once("SIGTERM", () => {
  server.close(() => void jobs.stop().finally(() => database.close()));
});
