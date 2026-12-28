import { expect, it, vi } from "vitest";
import { startJobs } from "../src/jobs.ts";

it("says that jobs work only after one was really done", async () => {
  const jobs = await startJobs(process.env["DATABASE_URL"] ?? "", 500);
  try {
    await vi.waitFor(() => expect(jobs.works()).toBe(true), {
      timeout: 10_000,
    });
  } finally {
    await jobs.stop();
  }
  await vi.waitFor(() => expect(jobs.works()).toBe(false), { timeout: 5000 });
});
