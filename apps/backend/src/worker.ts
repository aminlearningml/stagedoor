import express from "express";
import { required } from "./config.ts";
import { connectDatabase, type Db } from "./database.ts";
import { connectEmailSimulator } from "./email-simulator.ts";
import { findReady } from "./find-ready.ts";
import { startJobs, type JobSender } from "./jobs.ts";
import { log } from "./log.ts";
import { makePayouts, sendPayouts } from "./modules/billing/index.ts";
import { sendDueMessages, sendMessage } from "./modules/notifications/index.ts";
import {
  finishOrders,
  finishRefunds,
  handleChange,
  handleChanges,
} from "./modules/orders/index.ts";
import { connectPaymentSimulator } from "./payment-simulator.ts";
import { writeEmails } from "./write-emails.ts";

const databaseUrl = required("DATABASE_URL");
const database = connectDatabase(databaseUrl);
const payments = connectPaymentSimulator(required("PAYMENT_SIMULATOR_URL"));
const emails = connectEmailSimulator(required("EMAIL_SIMULATOR_URL"));
const writeEmail = writeEmails(required("WEB_URL"));
/** What the work on orders may ask for. */
const askFor = (sender: JobSender) => ({
  sendSoon: sender("sendMessage"),
  refundSoon: (db: Db) => sender("finishRefunds")(db, "all"),
});
const refunds = () => finishRefunds(database.db, payments);
const jobs = await startJobs(databaseUrl, {
  onRequest: {
    sendMessage: (id) => sendMessage(database.db, emails, writeEmail, id),
    handleMusicEventChange: (id, sender) =>
      handleChange(database.db, askFor(sender), id),
  },
  everyMinute: {
    // Its own job: many refunds must not keep late holds waiting (RFC-006).
    finishRefunds: refunds,
    // It also sends at once what it made. The other job tries the failed ones again.
    makePayouts: async () => {
      await makePayouts(database.db, findReady);
      await sendPayouts(database.db, payments);
    },
    sendPayouts: () => sendPayouts(database.db, payments),
    finishOrders: async (sender) => {
      await finishOrders(database.db, payments, sender("sendMessage"));
      // For a payment that came too late just now.
      await askFor(sender).refundSoon(database.db);
    },
    handleMusicEventChanges: (sender) =>
      handleChanges(database.db, askFor(sender)),
    // The safety net, for an attempt that failed or a worker that stopped halfway.
    sendDueMessages: () => sendDueMessages(database.db, emails, writeEmail),
  },
});

const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => {
  response.sendStatus(jobs.works() ? 200 : 503);
});
const server = app.listen(4001, (error) => {
  if (error) throw error;
  log("info", "worker is ready", { port: 4001 });
});

process.once("SIGTERM", () => {
  server.close();
  void jobs.stop().finally(() => database.close());
});
