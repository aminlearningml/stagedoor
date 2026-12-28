import { setTimeout as sleep } from "node:timers/promises";
import { expect, it, vi } from "vitest";
import { startJobs } from "../src/jobs.ts";

it("says that jobs work only while they are really done", async () => {
  let time = Date.parse("2027-07-10T18:00:00Z");
  const jobs = await startJobs(process.env["DATABASE_URL"] ?? "", {
    beatEveryMs: 200,
    now: () => time,
  });
  try {
    await vi.waitFor(() => expect(jobs.works()).toBe(true), {
      timeout: 10_000,
    });
    await jobs.stopWorking();
    time += 601;
    await sleep(500); // More jobs are sent in this time, and nobody does them.
    expect(jobs.works()).toBe(false);
  } finally {
    await jobs.stop();
  }
});
