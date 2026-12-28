import { createServer } from "./server.ts";

const server = createServer().listen(4003);
process.once("SIGTERM", () => server.close());
