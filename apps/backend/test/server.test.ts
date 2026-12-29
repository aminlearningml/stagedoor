import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDatabase } from "../src/database.ts";
import { createServer } from "../src/server.ts";
import { fakePayments } from "./fake-payments.ts";
import type { PartChecks } from "../src/system-parts.ts";

const withKey = { "x-app-key": "test-app-key" };
const knownQueries = { parts: "{ systemParts { name works } }" };
const database = connectDatabase(process.env["DATABASE_URL"] ?? "");
const secret = "select * from a_secret_table";

const checks: PartChecks = {
  database: () => database.ping(),
  worker: async () => {},
  paymentSimulator: () => Promise.reject(new Error(secret)),
  emailSimulator: async () => {},
};

async function listen(partChecks: PartChecks) {
  const server = (
    await createServer({
      payments: fakePayments(),
      appKey: "test-app-key",
      checks: partChecks,
      db: database.db,
      knownQueries,
    })
  ).listen(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/graphql`;
  return { server, url };
}

let running: Awaited<ReturnType<typeof listen>>;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  running = await listen(checks);
});

afterAll(async () => {
  running.server.close();
  await database.close();
});

describe("the backend", () => {
  it("says for each part whether it works, and hides why it doesn't", async () => {
    const response = await fetch(`${running.url}?id=parts`, {
      headers: withKey,
    });
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({
      data: {
        systemParts: [
          { name: "database", works: true },
          { name: "worker", works: true },
          { name: "paymentSimulator", works: false },
          { name: "emailSimulator", works: true },
        ],
      },
    });
    expect(body).not.toContain(secret);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers a known query that is sent as a POST", async () => {
    const response = await fetch(running.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-app-key": "test-app-key",
      },
      body: JSON.stringify({ id: "parts" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty("data.systemParts");
  });

  it("answers broken JSON with a code, and logs nothing of what was sent", async () => {
    vi.mocked(console.log).mockClear();
    const response = await fetch(running.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-app-key": "test-app-key",
      },
      body: '{"id":"parts","variables":{"email":"ana@example.com"',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      errors: [
        {
          message: "The request is not valid",
          extensions: { code: "invalidInput" },
        },
      ],
    });
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain(
      "ana@",
    );
  });

  it.each([
    ["a query text", "?query=%7BsystemParts%7Bname%7D%7D"],
    ["an unknown ID", "?id=other"],
    ["the name of an object property", "?id=toString"],
    ["nothing", ""],
  ])("refuses %s", async (_what, search) => {
    const response = await fetch(running.url + search, { headers: withKey });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      errors: [
        { message: "Unknown query", extensions: { code: "invalidInput" } },
      ],
    });
  });
});
