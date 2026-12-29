import { required } from "./config.ts";
import { connectDatabase } from "./database.ts";
import { demoAccounts, platformAccounts } from "./demo/accounts.ts";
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
// The second list is for Bruno, and only compose.yaml names it (ADR-010).
const queryFiles = [
  process.env["KNOWN_QUERIES_FILE"],
  process.env["MORE_KNOWN_QUERIES_FILE"],
].filter((file) => file !== undefined);

const jobs = await openJobSender(databaseUrl, [
  "sendMessage",
  "finishRefunds",
  "handleMusicEventChange",
]);
const askForRefunds = jobs.sender("finishRefunds");

const app = await createServer({
  appKey: required("WEB_APP_KEY"),
  db: database.db,
  demoLogins:
    process.env["DEMO_PLATFORM_ACCOUNTS"] === "true"
      ? [...demoAccounts, ...platformAccounts]
      : demoAccounts,
  emails: connectEmailSimulator(emailUrl),
  emailWebhookSecret: required("EMAIL_WEBHOOK_SECRET"),
  sendSoon: jobs.sender("sendMessage"),
  refundSoon: (db) => askForRefunds(db, "all"),
  changeSoon: jobs.sender("handleMusicEventChange"),
  payments: connectPaymentSimulator(paymentUrl),
  checks: {
    database: () => database.ping(),
    worker: () => answersHealth(workerUrl),
    paymentSimulator: () => answersHealth(paymentUrl),
    emailSimulator: () => answersHealth(emailUrl),
  },
  // Without a list, the backend refuses every query.
  knownQueries: readKnownQueries(queryFiles),
});
const server = app.listen(4000, (error) => {
  if (error) throw error;
  log("info", "backend is listening", { port: 4000 });
});

process.once("SIGTERM", () => {
  server.close(() => void jobs.stop().finally(() => database.close()));
});
