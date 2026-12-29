import { appendFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { email, startSimulator } from "./start-simulator.ts";

let simulator: Awaited<ReturnType<typeof startSimulator>>;
beforeEach(async () => {
  simulator = await startSimulator();
});
afterEach(() => simulator.stop());

it("says that the email simulator works", async () => {
  expect((await fetch(`${simulator.url()}/health`)).status).toBe(200);
});

describe("accepting", () => {
  it("delivers an email at once", async () => {
    expect(await simulator.send("msg_1-1")).toBe(200);
    expect(await simulator.inbox("msg_1-1", "msg_2-1")).toEqual([
      { id: "msg_1-1", ...email, dateDelivered: "2027-07-10T18:00:00.000Z" },
    ]);
  });

  it("keeps the first email with an ID, and ignores the next", async () => {
    await simulator.send("msg_1-1");
    expect(await simulator.send("msg_1-1", { text: "Another code" })).toBe(200);
    expect(await simulator.inbox("msg_1-1", "msg_1-1")).toMatchObject([
      { text: email.text },
    ]);
  });

  it("delivers to slow@example.com after a minute", async () => {
    await simulator.send("msg_1-1", { to: "Slow@example.com" });
    simulator.wait(59_999);
    expect(await simulator.inbox("msg_1-1")).toEqual([]);
    simulator.wait(1);
    expect(await simulator.inbox("msg_1-1")).toHaveLength(1);
  });

  it("never delivers to bounce@example.com", async () => {
    expect(await simulator.send("msg_1-1", { to: "bounce@example.com" })).toBe(
      200,
    );
    simulator.wait(86_400_000);
    expect(await simulator.inbox("msg_1-1")).toEqual([]);
  });

  it.each([
    ["a real address", { to: "ana@gmail.com" }],
    ["a second address", { to: "a@evil.org,ana@example.com" }],
    ["a subject of two lines", { subject: "Hi\nBcc: ana@example.com" }],
    ["no text", { text: undefined }],
    ["no HTML", { html: "" }],
  ])("refuses %s", async (_what, changes) => {
    expect(await simulator.send("msg_1-1", changes)).toBe(400);
    expect(await simulator.inbox("msg_1-1")).toEqual([]);
  });
});

it("remembers its emails after a restart, also when a crash cut off a line", async () => {
  await simulator.send("msg_1-1");
  simulator.restart(() =>
    appendFileSync(simulator.file, '{"kind":"email","id":"msg_2-1","t'),
  );
  await simulator.send("msg_3-1");
  simulator.restart();
  const kept = await simulator.inbox("msg_1-1", "msg_2-1", "msg_3-1");
  expect(kept.map(({ id }) => id)).toEqual(["msg_1-1", "msg_3-1"]);
});
