import express from "express";
import { required } from "./config.ts";
import { connectDatabase } from "./database.ts";
import { startJobs } from "./jobs.ts";
import { log } from "./log.ts";
import { finishOrders } from "./modules/orders/index.ts";
import { connectPaymentSimulator } from "./payment-simulator.ts";

const databaseUrl = required("DATABASE_URL");
const database = connectDatabase(databaseUrl);
const payments = connectPaymentSimulator(required("PAYMENT_SIMULATOR_URL"));
const jobs = await startJobs(databaseUrl, {
  everyMinute: { finishOrders: () => finishOrders(database.db, payments) },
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
