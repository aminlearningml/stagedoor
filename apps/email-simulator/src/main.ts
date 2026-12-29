import { createReporter } from "./reporter.ts";
import { createServer } from "./server.ts";
import { openStore } from "./store.ts";

const store = openStore(required("EMAILS_FILE"));
const reporter = createReporter({
  store,
  url: required("REPORT_URL"),
  secret: required("EMAIL_WEBHOOK_SECRET"),
});
const run = () => void reporter.run();
const server = createServer({ store, onAccepted: run }).listen(4003);
const timer = setInterval(run, 1000);

process.once("SIGTERM", () => {
  clearInterval(timer);
  // A report that is on its way now is sent again after the restart. It counts once.
  server.close(() => process.exit());
});

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`The setting ${name} is missing`);
  return value;
}
