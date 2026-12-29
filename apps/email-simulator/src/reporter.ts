import { Webhook } from "standardwebhooks";
import { deliveryOf } from "./delivery.ts";
import { logError } from "./log.ts";
import type { Email, Store } from "./store.ts";

const shortestWaitMs = 5000;
const longestWaitMs = 3 * 3_600_000;
const giveUpAfterMs = 24 * 3_600_000;
const mostAtOnce = 20;

/** Tells the backend what happened to each email, again and again until it says yes. */
export function createReporter({
  store,
  url,
  secret,
  now = Date.now,
  timeoutMs = 3000,
}: {
  store: Store;
  url: string;
  secret: string;
  now?: () => number;
  timeoutMs?: number;
}) {
  const webhook = new Webhook(secret);
  // Lost at a restart, which only means that we try again at once.
  const nextAttempts = new Map<string, number>();
  const busy = new Set<string>();
  const startedAt = now();

  /** Signed as Standard Webhooks describes. The ID stays the same, however often we send it. */
  async function send(email: Email): Promise<void> {
    const { outcome, time } = deliveryOf(email);
    const id = `report-${email.id}`;
    const sentAt = new Date(now());
    const body = JSON.stringify({
      type: `email.${outcome}`,
      timestamp: new Date(time).toISOString(),
      data: { emailId: email.id },
    });
    const response = await fetch(url, {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "content-type": "application/json",
        "webhook-id": id,
        "webhook-timestamp": String(Math.floor(sentAt.getTime() / 1000)),
        "webhook-signature": webhook.sign(id, sentAt, body),
      },
      body,
    });
    await response.body?.cancel();
    if (!response.ok)
      throw new Error(`the backend answered ${response.status}`);
  }

  async function report(email: Email): Promise<void> {
    const { id } = email;
    busy.add(id);
    try {
      await send(email);
      store.save({ kind: "report", emailId: id, status: "received" });
      nextAttempts.delete(id);
    } catch (error) {
      logError("a report was not received", error, { emailId: id });
      // The time that the simulator stood still doesn't count: nobody tried then.
      const age = now() - Math.max(deliveryOf(email).time, startedAt);
      if (age >= giveUpAfterMs) {
        store.save({ kind: "report", emailId: id, status: "givenUp" });
        nextAttempts.delete(id);
      } else {
        // As long as it has lasted already, so each wait is twice the one before.
        const wait = Math.min(
          Math.max(age, shortestWaitMs),
          longestWaitMs,
          giveUpAfterMs - age,
        );
        nextAttempts.set(id, now() + wait);
      }
    } finally {
      busy.delete(id);
    }
  }

  return {
    /** Sends every report that is due now. */
    async run(): Promise<void> {
      const due = store
        .unreported()
        .filter(
          (email) =>
            !busy.has(email.id) &&
            deliveryOf(email).time <= now() &&
            (nextAttempts.get(email.id) ?? 0) <= now(),
        )
        .slice(0, mostAtOnce);
      const results = await Promise.allSettled(due.map(report));
      // Such as a disk that is full. The next run tries again.
      for (const result of results)
        if (result.status === "rejected")
          logError("could not save a report", result.reason);
    },
  };
}
