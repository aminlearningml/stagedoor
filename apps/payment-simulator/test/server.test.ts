import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createServer } from "../src/server.ts";
import { openStore } from "../src/store.ts";

let folder: string;
let simulator: ReturnType<typeof start>;

function start(file: string) {
  const store = openStore(file);
  const server = createServer(store).listen(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    send: async (method: string, path: string, body?: object, wait = 2000) => {
      const response = await fetch(url + path, {
        method,
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(wait),
        ...(body && { body: JSON.stringify(body) }),
      });
      const { status } = (await response.json()) as { status?: string };
      return [response.status, status];
    },
    body: async (path: string) => (await fetch(url + path)).json(),
    health: () => fetch(`${url}/health`),
    stop: () => {
      server.close();
      server.closeAllConnections();
      store.close();
    },
  };
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "payments-"));
  simulator = start(join(folder, "payments"));
});
afterEach(() => {
  simulator.stop();
  rmSync(folder, { recursive: true });
});

const payment = (outcome: string, amountInCents = 5000) => ({
  amountInCents,
  priceCurrency: "EUR",
  outcome,
});
const refund = (amountInCents: number) => ({
  paymentId: "pay_1",
  amountInCents,
});

it("says that the payment simulator works", async () => {
  expect((await simulator.health()).status).toBe(200);
});

describe("a payment", () => {
  it("keeps its first answer, whatever is asked later", async () => {
    const { send } = simulator;
    expect(await send("PUT", "/payments/pay_1", payment("decline"))).toEqual([
      200,
      "declined",
    ]);
    expect(await send("PUT", "/payments/pay_1", payment("succeed"))).toEqual([
      200,
      "declined",
    ]);
    expect(await send("GET", "/payments/pay_1")).toEqual([200, "declined"]);
  });

  it("is made, although its answer is lost", async () => {
    const { send } = simulator;
    await expect(
      send("PUT", "/payments/pay_1", payment("loseAnswer"), 300),
    ).rejects.toThrow("timeout");
    expect(await send("GET", "/payments/pay_1")).toEqual([200, "paid"]);
    expect(await send("PUT", "/payments/pay_1", payment("loseAnswer"))).toEqual(
      [200, "paid"],
    );
  });

  it("gets one answer when it is sent many times at once", async () => {
    const { send } = simulator;
    const answers = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        send(
          "PUT",
          "/payments/pay_1",
          payment(index % 2 ? "succeed" : "decline"),
        ),
      ),
    );
    expect(new Set(answers.map(String)).size).toBe(1);
    expect(await send("GET", "/payments/pay_1")).toEqual(answers[0]);
  });

  it("refuses another amount for the same ID", async () => {
    const { send } = simulator;
    await send("PUT", "/payments/pay_1", payment("succeed"));
    const [status] = await send(
      "PUT",
      "/payments/pay_1",
      payment("succeed", 1),
    );
    expect(status).toBe(409);
  });

  it.each([
    ["no amount", { ...payment("succeed"), amountInCents: undefined }],
    ["an amount below zero", payment("succeed", -1)],
    ["half a cent", payment("succeed", 0.5)],
    ["an unknown outcome", payment("explode")],
    ["no currency", { ...payment("succeed"), priceCurrency: "" }],
  ])("refuses %s", async (_what, body) => {
    const { send } = simulator;
    expect((await send("PUT", "/payments/pay_1", body))[0]).toBe(400);
    expect((await send("GET", "/payments/pay_1"))[0]).toBe(404);
  });
});

it("says how much was paid", async () => {
  await simulator.send("PUT", "/payments/pay_1", payment("succeed", 1050));
  expect(await simulator.body("/payments/pay_1")).toEqual({
    id: "pay_1",
    status: "paid",
    amountInCents: 1050,
  });
});

describe("cancelling a payment", () => {
  it("stops an ID that was never received from paying later", async () => {
    const { send } = simulator;
    expect((await send("GET", "/payments/pay_1"))[0]).toBe(404);
    expect(await send("POST", "/payments/pay_1/cancel")).toEqual([
      200,
      "cancelled",
    ]);
    expect(await send("PUT", "/payments/pay_1", payment("succeed"))).toEqual([
      200,
      "cancelled",
    ]);
  });

  it("tells what happened when the payment came first", async () => {
    const { send } = simulator;
    await send("PUT", "/payments/pay_1", payment("succeed"));
    expect(await send("POST", "/payments/pay_1/cancel")).toEqual([200, "paid"]);
  });
});

describe("a refund", () => {
  it("is made once, and never for more than was paid", async () => {
    const { send } = simulator;
    await send("PUT", "/payments/pay_1", payment("succeed"));
    for (let again = 0; again < 2; again++)
      expect(await send("PUT", "/refunds/rfd_1-1", refund(5000))).toEqual([
        200,
        "complete",
      ]);
    expect(await send("PUT", "/refunds/rfd_2-1", refund(1))).toEqual([
      200,
      "failed",
    ]);
  });

  it("is never more than was paid when many are sent at once", async () => {
    const { send } = simulator;
    await send("PUT", "/payments/pay_1", payment("succeed"));
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        send("PUT", `/refunds/rfd_${index}-1`, refund(5000)),
      ),
    );
    expect(answers.filter(([, status]) => status === "complete")).toHaveLength(
      1,
    );
  });

  it("keeps its failed answer, and can succeed with the next number", async () => {
    const { send } = simulator;
    // The payment isn't there yet, so there is nothing to refund.
    expect(await send("PUT", "/refunds/rfd_1-1", refund(5000))).toEqual([
      200,
      "failed",
    ]);
    await send("PUT", "/payments/pay_1", payment("succeed"));
    expect(await send("PUT", "/refunds/rfd_1-1", refund(5000))).toEqual([
      200,
      "failed",
    ]);
    expect(await send("PUT", "/refunds/rfd_1-2", refund(5000))).toEqual([
      200,
      "complete",
    ]);
  });

  it("fails for a payment that was declined", async () => {
    const { send } = simulator;
    await send("PUT", "/payments/pay_1", payment("decline"));
    expect(await send("PUT", "/refunds/rfd_1-1", refund(5000))).toEqual([
      200,
      "failed",
    ]);
  });
});

it("remembers everything after a restart, also when a crash cut off a line", async () => {
  await simulator.send("PUT", "/payments/pay_1", payment("succeed"));
  await simulator.send("PUT", "/refunds/rfd_1-1", refund(5000));
  simulator.stop();
  const file = join(folder, "payments");
  appendFileSync(file, '{"kind":"payment","id":"pay_2","sta');
  for (let restart = 0; restart < 2; restart++) {
    simulator = start(file);
    const { send } = simulator;
    expect(await send("GET", "/payments/pay_1")).toEqual([200, "paid"]);
    expect(await send("PUT", "/refunds/rfd_1-1", refund(5000))).toEqual([
      200,
      "complete",
    ]);
    // The first time it is new, and after the second start it is known.
    expect(await send("PUT", "/payments/pay_3", payment("succeed"))).toEqual([
      200,
      "paid",
    ]);
    if (restart === 0) simulator.stop();
  }
});

it("still knows a lost, a declined and a cancelled payment after a restart", async () => {
  await expect(
    simulator.send("PUT", "/payments/pay_1", payment("loseAnswer"), 300),
  ).rejects.toThrow("timeout");
  await simulator.send("PUT", "/payments/pay_2", payment("decline"));
  await simulator.send("POST", "/payments/pay_3/cancel");
  simulator.stop();
  simulator = start(join(folder, "payments"));
  const { send } = simulator;
  expect(await send("GET", "/payments/pay_1")).toEqual([200, "paid"]);
  // A late request can't charge after all.
  for (const [id, status] of [
    ["pay_2", "declined"],
    ["pay_3", "cancelled"],
  ])
    expect(await send("PUT", `/payments/${id}`, payment("succeed"))).toEqual([
      200,
      status,
    ]);
});

it("pays an organiser once per ID, also after a restart", async () => {
  const payout = { amountInCents: 3600, priceCurrency: "EUR" };
  const send = (body: object = payout) =>
    simulator.send("PUT", "/payouts/out_1-1", body);
  expect(await send()).toEqual([200, "complete"]);
  simulator.stop();
  simulator = start(join(folder, "payments"));
  expect(await send()).toEqual([200, "complete"]);
  expect((await send({ ...payout, amountInCents: 1 }))[0]).toBe(409);
  expect((await send({ amountInCents: 0, priceCurrency: "EUR" }))[0]).toBe(400);
});
