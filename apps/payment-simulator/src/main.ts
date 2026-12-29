import { createServer } from "./server.ts";
import { openStore } from "./store.ts";

const file = process.env["PAYMENTS_FILE"];
if (!file) throw new Error("The setting PAYMENTS_FILE is missing");

const store = openStore(file);
const server = createServer(store).listen(4002);
process.once("SIGTERM", () => {
  server.close(() => store.close());
  // A payment whose answer is "lost" would keep us waiting.
  server.closeAllConnections();
});
