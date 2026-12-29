import { expect, it } from "vitest";
import { queue } from "../src/modules/identity/queue.ts";

const full = () => new Error("full");

const broken = () => Promise.reject(new Error("broken"));

it("runs a few at once, lets some wait, and refuses the rest", async () => {
  const inTurn = queue({ atOnce: 2, waiting: 20 }, full);
  let running = 0;
  let most = 0;
  const all = await Promise.allSettled(
    Array.from({ length: 30 }, () =>
      inTurn(async () => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
      }),
    ),
  );
  expect(most).toBe(2);
  expect(all.filter((one) => one.status === "rejected")).toHaveLength(8);
});

it("gives a place back when the work fails", async () => {
  const inTurn = queue({ atOnce: 1, waiting: 1 }, full);
  const failed = await Promise.allSettled([inTurn(broken), inTurn(broken)]);
  expect(failed.map((one) => one.status)).toEqual(["rejected", "rejected"]);
  expect(await inTurn(async () => "works")).toBe("works");
});
