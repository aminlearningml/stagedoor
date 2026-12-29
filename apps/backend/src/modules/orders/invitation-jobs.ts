// Ends the links that nobody took, and lets go of their tickets (RFC-007, section 11).
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { writeId } from "../../ids.ts";
import { errorText, log } from "../../log.ts";
import {
  findLateInvitationHolds,
  releaseInvitationHold,
} from "../inventory/index.ts";
import { ticketInvitation } from "./tables.ts";

/**
 * Ends an open link, and gives its tickets back. In the caller's transaction, after the lock on
 * the link.
 */
export async function closeInvitation(
  db: Db,
  id: string,
  invitationStatus: "withdrawn" | "expired",
): Promise<void> {
  await db
    .update(ticketInvitation)
    .set({ invitationStatus })
    .where(eq(ticketInvitation.id, id));
  await releaseInvitationHold(db, id);
}

const close = (
  db: Db,
  id: string,
  invitationStatus: "withdrawn" | "expired",
): Promise<boolean> =>
  db.transaction(async (transaction) => {
    const [found] = await transaction
      .select({ invitationStatus: ticketInvitation.invitationStatus })
      .from(ticketInvitation)
      .where(eq(ticketInvitation.id, id))
      // Someone is taking it right now. The next run looks again.
      .for("update", { skipLocked: true });
    if (found?.invitationStatus !== "open") return false;
    await closeInvitation(transaction, id, invitationStatus);
    return true;
  });

async function closeAll(
  db: Db,
  ids: string[],
  invitationStatus: "withdrawn" | "expired",
): Promise<void> {
  for (const id of ids) {
    try {
      await close(db, id, invitationStatus);
    } catch (error) {
      // One link that fails must not keep the others open.
      log("error", "could not end a link", {
        ticketInvitationId: writeId("TicketInvitation", id),
        error: errorText(error),
      });
    }
  }
}

/** It can run twice at once, or stop halfway: the next run does the rest. */
export async function expireLateInvitations(db: Db): Promise<void> {
  await closeAll(db, await findLateInvitationHolds(db), "expired");
  // A link of a customer holds nothing, so it isn't found above.
  await db
    .update(ticketInvitation)
    .set({ invitationStatus: "expired" })
    .where(
      and(
        eq(ticketInvitation.sharedBy, "customer"),
        eq(ticketInvitation.invitationStatus, "open"),
        sql`${ticketInvitation.expires} <= now()`,
      ),
    );
}

/** After a cancellation, no link of the concert works any more. */
export async function withdrawInvitationsOf(
  db: Db,
  musicEventId: string,
): Promise<void> {
  const rows = await db
    .select({ id: ticketInvitation.id })
    .from(ticketInvitation)
    .where(
      and(
        eq(ticketInvitation.musicEventId, musicEventId),
        sql`${ticketInvitation.invitationStatus} = 'open'`,
      ),
    );
  await closeAll(
    db,
    rows.map((row) => row.id),
    "withdrawn",
  );
}
