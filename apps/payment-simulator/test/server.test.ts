import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createServer } from "../src/server.ts";

it("says that the payment simulator works", async () => {
  const server = createServer().listen(0);
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/health`);
  server.close();
  expect(response.status).toBe(200);
});
