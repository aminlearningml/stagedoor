import { Webhook } from "standardwebhooks";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { secret, startSimulator } from "./start-simulator.ts";

const day = 86_400_000;
const log = vi.spyOn(console, "log");
let simulator: Awaited<ReturnType<typeof startSimulator>>;
beforeEach(async () => {
  log.mockReset().mockImplementation(() => {});
  simulator = await startSimulator();
});
afterEach(() => simulator.stop());

it("reports once what happened to each email", async () => {
  await simulator.send("msg_1-1");
  await simulator.send("msg_2-1", { to: "bounce@example.com" });
  await simulator.report();
  await simulator.report();
  expect(
    simulator.received
      .map(({ body }) => JSON.parse(body) as object)
      .toSorted((one, other) =>
        JSON.stringify(one).localeCompare(JSON.stringify(other)),
      ),
  ).toEqual([
    {
      type: "email.bounced",
      timestamp: "2027-07-10T18:00:00.000Z",
      data: { emailId: "msg_2-1" },
    },
    {
      type: "email.delivered",
      timestamp: "2027-07-10T18:00:00.000Z",
      data: { emailId: "msg_1-1" },
    },
  ]);
});

it("signs a report as Standard Webhooks describes", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: simulator.now() });
  try {
    await simulator.send("msg_1-1");
    await simulator.report();
    const [{ headers, body }] = simulator.received as [
      (typeof simulator.received)[0],
    ];
    const signed = headers as Record<string, string>;
    expect(() => new Webhook(secret).verify(body, signed)).not.toThrow();
    expect(() => new Webhook(secret).verify(`${body} `, signed)).toThrow();
  } finally {
    vi.useRealTimers();
  }
});

it("reports a slow email only when it is delivered", async () => {
  await simulator.send("msg_1-1", { to: "slow@example.com" });
  await simulator.report();
  expect(simulator.received).toHaveLength(0);
  simulator.wait(60_000);
  await simulator.report();
  expect(simulator.received).toHaveLength(1);
});

it.each([500, "silence"] as const)(
  "tries again with the same ID after %s, and waits longer each time",
  async (failure) => {
    simulator.backendAnswers(failure);
    await simulator.send("msg_1-1");
    const waits: number[] = [];
    let last = simulator.now();
    for (let second = 0; second < 60; second++) {
      const before = simulator.received.length;
      await simulator.report();
      if (simulator.received.length > before) {
        waits.push((simulator.now() - last) / 1000);
        last = simulator.now();
      }
      simulator.wait(1000);
    }
    expect(waits).toEqual([0, 5, 5, 10, 20]);
    simulator.backendAnswers(204);
    await simulator.report();
    simulator.wait(day);
    await simulator.report();
    expect(simulator.received).toHaveLength(6);
    const ids = simulator.received.map(({ headers }) => headers["webhook-id"]);
    expect(new Set(ids).size).toBe(1);
  },
);

it("sends a report that wasn't received again after a restart", async () => {
  simulator.backendAnswers(500);
  await simulator.send("msg_1-1");
  await simulator.report();
  simulator.backendAnswers(204);
  simulator.restart();
  await simulator.report();
  expect(simulator.received).toHaveLength(2);
  simulator.restart();
  await simulator.report();
  expect(simulator.received).toHaveLength(2);
});

it("stops after a day, also after a restart", async () => {
  simulator.backendAnswers(500);
  await simulator.send("msg_1-1");
  await simulator.report();
  simulator.wait(day);
  await simulator.report();
  expect(simulator.received).toHaveLength(2);
  simulator.wait(day);
  await simulator.report();
  simulator.restart();
  await simulator.report();
  expect(simulator.received).toHaveLength(2);
});

it("still reports a bounce when the same ID comes again with another address", async () => {
  await simulator.send("msg_1-1", { to: "bounce@example.com" });
  await simulator.send("msg_1-1");
  await simulator.report();
  await simulator.send("msg_1-1");
  await simulator.report();
  expect(await simulator.inbox("msg_1-1")).toEqual([]);
  expect(
    simulator.received.map(({ body }) => JSON.parse(body) as object),
  ).toMatchObject([{ type: "email.bounced", data: { emailId: "msg_1-1" } }]);
});

it("sends a report once when two rounds run at the same time", async () => {
  await simulator.send("msg_1-1");
  await Promise.all([simulator.report(), simulator.report()]);
  expect(simulator.received).toHaveLength(1);
});

it("signs a late report with the time of that attempt, so the backend doesn't find it too old", async () => {
  simulator.backendAnswers(500);
  await simulator.send("msg_1-1");
  await simulator.report();
  simulator.wait(3_600_000);
  await simulator.report();
  expect(simulator.received).toHaveLength(2);
  const { headers, body } = simulator.received[1]!;
  vi.useFakeTimers({ toFake: ["Date"], now: simulator.now() });
  try {
    expect(() =>
      new Webhook(secret).verify(body, headers as Record<string, string>),
    ).not.toThrow();
  } finally {
    vi.useRealTimers();
  }
});

it("still reports when the backend comes back after 23 hours", async () => {
  simulator.backendAnswers(500);
  await simulator.send("msg_1-1");
  const minutes = async (count: number) => {
    for (let minute = 0; minute < count; minute++) {
      await simulator.report();
      simulator.wait(60_000);
    }
  };
  await minutes(23 * 60);
  const missed = simulator.received.length;
  simulator.backendAnswers(204);
  await minutes(4 * 60);
  expect(simulator.received).toHaveLength(missed + 1);
});

it("keeps trying after a start, also when it stood still for days", async () => {
  await simulator.send("msg_1-1");
  simulator.wait(2 * day);
  simulator.backendAnswers(500);
  simulator.restart();
  await simulator.report();
  simulator.backendAnswers(204);
  simulator.wait(5000);
  await simulator.report();
  expect(simulator.received).toHaveLength(2);
});

it("leaves no address and no content in the log", async () => {
  simulator.backendAnswers(500);
  await simulator.send("msg_1-1");
  await simulator.send("msg_2-1", { to: "ana@gmail.com" });
  await fetch(`${simulator.url()}/emails/msg_3-1`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: '{"to":guest-7f3a@example.com}',
  });
  await simulator.report();
  const lines = JSON.stringify(log.mock.calls);
  expect(lines).toContain("msg_1-1");
  expect(lines).not.toMatch(/guest-7f3a|gmail|Enjoy|Late Trams/);
});
