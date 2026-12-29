import { sql } from "drizzle-orm";
import { fromDrizzle, PgBoss } from "pg-boss";
import type { Db } from "./database.ts";
import { errorText, log } from "./log.ts";

const heartbeat = "heartbeat";

/** Gives a way to ask for this job, for one row. It is saved in the caller's transaction. */
export type JobSender = (
  job: string,
) => (transaction: Db, id: string) => Promise<void>;

const senderOf =
  (boss: PgBoss): JobSender =>
  (job) =>
  async (transaction, id) => {
    await boss.send(job, { id }, { db: fromDrizzle(transaction, sql) });
  };

async function startBoss(options: ConstructorParameters<typeof PgBoss>[0]) {
  const boss = new PgBoss(options);
  boss.on("error", (error) =>
    log("error", "job runner", { error: errorText(error) }),
  );
  await boss.start();
  return boss;
}

/** A job that isn't done within a minute is left to the job of every minute. */
const createQueue = (boss: PgBoss, name: string) =>
  boss.createQueue(name, {
    retryLimit: 0,
    retentionSeconds: 60,
    deleteAfterSeconds: 60,
  });

/** For a program that asks for jobs, and leaves the work to the worker. */
export async function openJobSender(databaseUrl: string, jobs: string[]) {
  const boss = await startBoss({
    connectionString: databaseUrl,
    max: 2,
    supervise: false,
    schedule: false,
  });
  // It may start before the worker does.
  for (const job of jobs) await createQueue(boss, job);
  return { sender: senderOf(boss), stop: () => boss.stop() };
}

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
    onRequest = {},
  }: {
    beatEveryMs?: number;
    now?: () => number;
    /** Work to do at the start and every minute, by name. It must be safe to run twice. */
    everyMinute?: Record<string, (sender: JobSender) => Promise<unknown>>;
    /** Work for one row, by name, as soon as a sender asks for it. */
    onRequest?: Record<
      string,
      (id: string, sender: JobSender) => Promise<unknown>
    >;
  } = {},
) {
  const boss = await startBoss({ connectionString: databaseUrl });
  const sender = senderOf(boss);
  await createQueue(boss, heartbeat);

  let lastDone = -Infinity;
  await boss.work(heartbeat, { pollingIntervalSeconds: 1 }, async () => {
    lastDone = now();
  });
  const beat = () =>
    boss.send(heartbeat, {}).catch((error: unknown) => {
      log("error", "could not send a job", { error: errorText(error) });
    });
  await beat();
  const timer = setInterval(() => void beat(), beatEveryMs);

  for (const [name, work] of Object.entries(onRequest)) {
    await createQueue(boss, name);
    await boss.work<{ id: string }>(
      name,
      { pollingIntervalSeconds: 1, batchSize: 10 },
      async (requests) => {
        await Promise.all(requests.map(({ data }) => work(data.id, sender)));
      },
    );
  }

  // A job that this version no longer has.
  for (const { name } of await boss.getSchedules())
    if (!Object.hasOwn(everyMinute, name)) await boss.unschedule(name);
  for (const [name, work] of Object.entries(everyMinute)) {
    await createQueue(boss, name);
    await boss.work(name, async () => {
      try {
        await work(sender);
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
    stopWorking: () => boss.offWork(heartbeat),
    async stop(): Promise<void> {
      clearInterval(timer);
      await boss.stop();
    },
  };
}
