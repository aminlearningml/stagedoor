import { createServer } from "./server.ts";

const server = createServer().listen(4002);
process.once("SIGTERM", () => server.close());
