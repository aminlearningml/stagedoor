import { expect, it, vi } from "vitest";
import { BackendRefused } from "../lib/backend.ts";
import { answerChange, isSecure } from "../lib/changes.ts";

const request = (headers: Record<string, string>) =>
  new Request("http://inside:3000/api/orders", { method: "POST", headers });

const ours = { host: "stagedoor.example", origin: "https://stagedoor.example" };

it.each([
  ["another site", { ...ours, origin: "https://elsewhere.example" }],
  ["another port", { ...ours, origin: "https://stagedoor.example:8443" }],
  ["a hidden origin", { ...ours, origin: "null" }],
  ["no origin", { host: ours.host }],
])("refuses a change with %s", async (_what, headers) => {
  const change = vi.fn(async () => ({}));
  expect((await answerChange(request(headers), change)).status).toBe(403);
  expect(change).not.toHaveBeenCalled();
});

it("does a change of our own site, and says why when it can't", async () => {
  const done = await answerChange(request(ours), async () => ({
    orderId: "1",
  }));
  expect(done.headers.get("cache-control")).toBe("no-store");
  expect(await done.json()).toEqual({ orderId: "1" });
  const refused = await answerChange(request(ours), async () => {
    throw new BackendRefused("soldOut");
  });
  expect(await refused.json()).toEqual({ code: "soldOut" });
});

it.each([new BackendRefused("internal"), new Error("connection lost")])(
  "says that nobody knows what happened after %s",
  async (error) => {
    const answer = await answerChange(request(ours), async () => {
      throw error;
    });
    expect(await answer.json()).toEqual({ code: "noAnswer" });
  },
);

it("knows whether the visitor uses HTTPS", () => {
  expect(isSecure(request(ours))).toBe(true);
  expect(isSecure(request({ ...ours, origin: "http://localhost:3000" }))).toBe(
    false,
  );
});
