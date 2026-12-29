import express from "express";
import { required } from "./config.ts";
import { connectDatabase } from "./database.ts";
import { startJobs } from "./jobs.ts";
import { log } from "./log.ts";
import { expireLateOrders } from "./modules/orders/index.ts";

const databaseUrl = required("DATABASE_URL");
const database = connectDatabase(databaseUrl);
const jobs = await startJobs(databaseUrl, {
  everyMinute: { releaseLateHolds: () => expireLateOrders(database.db) },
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
