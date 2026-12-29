import express from "express";
import { required } from "./config.ts";
import { connectDatabase } from "./database.ts";
import { connectEmailSimulator } from "./email-simulator.ts";
import { startJobs } from "./jobs.ts";
import { log } from "./log.ts";
import { sendDueMessages, sendMessage } from "./modules/notifications/index.ts";
import { finishOrders } from "./modules/orders/index.ts";
import { connectPaymentSimulator } from "./payment-simulator.ts";
import { writeEmails } from "./write-emails.ts";

const databaseUrl = required("DATABASE_URL");
const database = connectDatabase(databaseUrl);
const payments = connectPaymentSimulator(required("PAYMENT_SIMULATOR_URL"));
const emails = connectEmailSimulator(required("EMAIL_SIMULATOR_URL"));
const writeEmail = writeEmails(required("WEB_URL"));
const jobs = await startJobs(databaseUrl, {
  onRequest: {
    sendMessage: (id) => sendMessage(database.db, emails, writeEmail, id),
  },
  everyMinute: {
    finishOrders: (sender) =>
      finishOrders(database.db, payments, sender("sendMessage")),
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
