import { and, asc, eq, lte, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { Email, EmailProvider } from "../../email-simulator.ts";
import { writeId } from "../../ids.ts";
import { inGroups } from "../../in-groups.ts";
import { errorText, log } from "../../log.ts";
import { message, messageHistory, notification } from "./tables.ts";

/** Asks the worker to send this message as soon as the transaction is saved. */
export type SendSoon = (db: Db, messageId: string) => Promise<void>;

/**
 * Prepares an email, in the transaction that takes the message, and gives a
 * function that writes it. Orders and Identity know what is in it, and they already call this
 * module, so the worker passes this in (RFC-003). The subject is that of the template.
 */
export type WriteEmail = (
  transaction: Db,
  subjectId: string,
  template: (typeof notification.$inferSelect)["template"],
  /** The change of a concert, for an email about one. */
  causeId: string | null,
) => Promise<(db: Db) => Promise<Omit<Email, "to">>>;

/** The wait after each attempt that failed. After the attempt that follows the last one, we stop. */
const waitsInMinutes = [1, 5, 15, 60, 3 * 60, 6 * 60, 12 * 60];
const mostAttempts = waitsInMinutes.length + 1;

/** The ID at the provider. A retry has the same one, and an email to a new address doesn't. */
export const emailIdOf = (id: string, sendNumber: number): string =>
  `${writeId("Message", id)}-${sendNumber}`;

/** For a message that waits, and for one that was being sent when the worker stopped. */
const isDue = lte(message.nextAttemptDate, sql`now()`);

/** Sends every message whose time has come. It can run twice at once, or stop halfway. */
export async function sendDueMessages(
  db: Db,
  provider: EmailProvider,
  writeEmail: WriteEmail,
): Promise<void> {
  const due = await db
    .select({ id: message.id })
    .from(message)
    .where(isDue)
    .orderBy(asc(message.nextAttemptDate));
  await inGroups(due, ({ id }) => sendMessage(db, provider, writeEmail, id));
}

/** Tries once to send a message, if its time has come. Never throws: the next run tries again. */
export async function sendMessage(
  db: Db,
  provider: EmailProvider,
  writeEmail: WriteEmail,
  id: string,
): Promise<void> {
  const fields = { messageId: writeId("Message", id) };
  try {
    const taken = await take(db, writeEmail, id);
    if (!taken) return;
    try {
      const email = await taken.write(db);
      // No transaction is open while we wait.
      await provider.send(emailIdOf(id, taken.sendNumber), {
        to: taken.toRecipient,
        ...email,
      });
    } catch (error) {
      log("error", "a message was not accepted", {
        ...fields,
        error: errorText(error),
      });
      await giveBack(db, taken);
      return;
    }
    await finish(db, taken);
  } catch (error) {
    log("error", "could not send a message", {
      ...fields,
      error: errorText(error),
    });
  }
}

interface Taken {
  id: string;
  sendNumber: number;
  attempts: number;
  toRecipient: string;
  write: Awaited<ReturnType<WriteEmail>>;
}

/** Marks a message as being sent. Undefined when it isn't due, or when someone else has it. */
const take = (
  db: Db,
  writeEmail: WriteEmail,
  id: string,
): Promise<Taken | undefined> =>
  db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(message)
      .innerJoin(notification, eq(notification.id, message.notificationId))
      .where(and(eq(message.id, id), isDue))
      .for("update", { of: message, skipLocked: true });
    if (!found) return undefined;
    const { sendNumber, toRecipient } = found.Message;
    // The worker stopped during the last attempt.
    if (found.Message.attempts >= mostAttempts) {
      await fail(transaction, found.Message);
      return undefined;
    }
    const attempts = found.Message.attempts + 1;
    await transaction
      .update(message)
      .set({
        messageStatus: "sending",
        attempts,
        // If the worker stops now, the message is due again after a minute.
        nextAttemptDate: sql`now() + interval '1 minute'`,
      })
      .where(eq(message.id, id));
    await transaction
      .insert(messageHistory)
      .values({ messageId: id, sendNumber, kind: "attempted" });
    return {
      id,
      sendNumber,
      attempts,
      toRecipient,
      write: await prepare(transaction, writeEmail, found.Notification),
    };
  });

/** An email that can't be written also counts as an attempt. Otherwise we would try forever. */
async function prepare(
  db: Db,
  writeEmail: WriteEmail,
  { subjectId, template, causeId }: typeof notification.$inferSelect,
): Promise<Taken["write"]> {
  try {
    // A transaction inside the other one: when it breaks, only its own work is undone.
    return await db.transaction((inner) =>
      writeEmail(inner, subjectId, template, causeId),
    );
  } catch (error) {
    return () => Promise.reject(error);
  }
}

/** Only while this attempt is the current one. A report may have come first. */
const isStill = ({ id, sendNumber, attempts }: Taken) =>
  and(
    eq(message.id, id),
    eq(message.messageStatus, "sending"),
    eq(message.sendNumber, sendNumber),
    eq(message.attempts, attempts),
  );

/** The provider accepted it. */
const finish = (db: Db, taken: Taken): Promise<void> =>
  db.transaction(async (transaction) => {
    await transaction
      .update(message)
      .set({
        messageStatus: "sent",
        nextAttemptDate: null,
        dateSent: sql`now()`,
      })
      .where(isStill(taken));
    await transaction.insert(messageHistory).values({
      messageId: taken.id,
      sendNumber: taken.sendNumber,
      kind: "accepted",
    });
  });

/** No answer, or an error. It waits for its next attempt, or it was the last one. */
const giveBack = (db: Db, taken: Taken): Promise<void> =>
  db.transaction(async (transaction) => {
    const wait = waitsInMinutes[taken.attempts - 1];
    const [current] = await transaction
      .select({ id: message.id })
      .from(message)
      .where(isStill(taken))
      .for("update");
    if (!current) return;
    if (wait === undefined) {
      await fail(transaction, taken);
      return;
    }
    await transaction
      .update(message)
      .set({
        messageStatus: "queued",
        nextAttemptDate: sql`now() + make_interval(mins => ${wait})`,
      })
      .where(eq(message.id, taken.id));
  });

async function fail(
  db: Db,
  { id, sendNumber }: { id: string; sendNumber: number },
): Promise<void> {
  await db
    .update(message)
    .set({ messageStatus: "failed", nextAttemptDate: null })
    .where(eq(message.id, id));
  await db
    .insert(messageHistory)
    .values({ messageId: id, sendNumber, kind: "failed" });
  log("error", "a message failed after its last attempt", {
    messageId: writeId("Message", id),
  });
}
