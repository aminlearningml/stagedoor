import express from "express";
import { required } from "./config.ts";
import { startJobs } from "./jobs.ts";
import { log } from "./log.ts";

const jobs = await startJobs(required("DATABASE_URL"));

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
  void jobs.stop();
});
