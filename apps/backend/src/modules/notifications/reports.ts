import { eq, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { readId } from "../../ids.ts";
import { log } from "../../log.ts";
import { message, messageHistory } from "./tables.ts";

/**
 * Saves what the provider says about an email. A report can come twice, late, or before we know
 * that the email was accepted (RFC-003).
 */
export async function receiveReport(
  db: Db,
  {
    reportId,
    emailId,
    outcome,
  }: { reportId: string; emailId: string; outcome: "delivered" | "bounced" },
): Promise<void> {
  const [, readableId = "", number] = /^(\w+)-([1-9])$/.exec(emailId) ?? [];
  const id = readId("Message", readableId);
  const sendNumber = Number(number);
  const isKnown =
    id !== undefined &&
    (await db.transaction(async (transaction) => {
      // The message first, as every step that changes one.
      const [found] = await transaction
        .select()
        .from(message)
        .where(eq(message.id, id))
        .for("update");
      if (!found || sendNumber > found.sendNumber) return false;
      const added = await transaction
        .insert(messageHistory)
        .values({
          messageId: id,
          sendNumber,
          kind: outcome,
          providerEventId: reportId,
        })
        .onConflictDoNothing()
        .returning({ id: messageHistory.id });
      if (
        added.length > 0 &&
        sendNumber === found.sendNumber &&
        found.messageStatus !== "delivered" &&
        found.messageStatus !== "bounced"
      )
        await transaction
          .update(message)
          .set({
            messageStatus: outcome,
            nextAttemptDate: null,
            dateSent: sql`coalesce(${message.dateSent}, now())`,
          })
          .where(eq(message.id, id));
      return true;
    }));
  // Such as after someone started over with an empty database.
  if (!isKnown) log("info", "a report about an unknown message", { reportId });
}
