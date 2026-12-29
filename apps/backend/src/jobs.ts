import { PgBoss } from "pg-boss";
import { errorText, log } from "./log.ts";

const queue = "heartbeat";

/**
 * Starts the job runner. It sends itself a job again and again: only when such a job comes
 * out at the other end do we know that jobs are really being done.
 */
export async function startJobs(
  databaseUrl: string,
  {
    beatEveryMs = 5000,
    now = Date.now,
    everyMinute = {},
  }: {
    beatEveryMs?: number;
    now?: () => number;
    /** Work to do at the start and every minute, by name. It must be safe to run twice. */
    everyMinute?: Record<string, () => Promise<unknown>>;
  } = {},
) {
  const boss = new PgBoss(databaseUrl);
  boss.on("error", (error) =>
    log("error", "job runner", { error: errorText(error) }),
  );
  await boss.start();
  await boss.createQueue(queue, {
    retentionSeconds: 60,
    deleteAfterSeconds: 60,
  });

  let lastDone = -Infinity;
  await boss.work(queue, { pollingIntervalSeconds: 1 }, async () => {
    lastDone = now();
  });
  const beat = () =>
    boss.send(queue, {}).catch((error: unknown) => {
      log("error", "could not send a job", { error: errorText(error) });
    });
  await beat();
  const timer = setInterval(() => void beat(), beatEveryMs);

  // A job that this version no longer has.
  for (const { name } of await boss.getSchedules())
    if (!Object.hasOwn(everyMinute, name)) await boss.unschedule(name);
  for (const [name, work] of Object.entries(everyMinute)) {
    await boss.createQueue(name, {
      retentionSeconds: 60,
      deleteAfterSeconds: 60,
    });
    await boss.work(name, async () => {
      try {
        await work();
      } catch (error) {
        log("error", "a job failed", { job: name, error: errorText(error) });
        throw error;
      }
    });
    // Also at once, to catch up after a stop.
    await boss.send(name, {});
    await boss.schedule(name, "* * * * *");
  }

  return {
    works: () => now() - lastDone < beatEveryMs * 3,
    /** Jobs are still sent, but no longer done. */
    stopWorking: () => boss.offWork(queue),
    async stop(): Promise<void> {
      clearInterval(timer);
      await boss.stop();
    },
  };
}
