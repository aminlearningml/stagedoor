import { required } from "./config.ts";
import { connectDatabase } from "./database.ts";
import { answersHealth } from "./health.ts";
import { readKnownQueries } from "./known-queries.ts";
import { log } from "./log.ts";
import { connectPaymentSimulator } from "./payment-simulator.ts";
import { createServer } from "./server.ts";

const database = connectDatabase(required("DATABASE_URL"));
const workerUrl = required("WORKER_URL");
const paymentUrl = required("PAYMENT_SIMULATOR_URL");
const emailUrl = required("EMAIL_SIMULATOR_URL");
const queriesFile = process.env["KNOWN_QUERIES_FILE"];

const app = await createServer({
  appKey: required("WEB_APP_KEY"),
  db: database.db,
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
  server.close(() => void database.close());
});
