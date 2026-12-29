// What a cancellation, a postponement or a move does to the orders (RFC-006, section 8).
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { writeId } from "../../ids.ts";
import { errorText, log } from "../../log.ts";
import {
  findChangeToHandle,
  findUnhandledChanges,
  markHandled,
} from "../catalog/index.ts";
import { findTickets } from "../inventory/index.ts";
import type { SendSoon } from "../notifications/index.ts";
import { withdrawInvitationsOf } from "./invitation-jobs.ts";
import { releaseOrder } from "./release.ts";
import type { RefundSoon } from "./requests.ts";
import { returnAndRefund } from "./returns.ts";
import { order, refundRequest, ticketInvitation } from "./tables.ts";
import { tellAboutChange } from "./tell.ts";
import { findSource, hasTickets } from "./transfers.ts";

/** A run stops after this, and the next one continues. */
const runsForMs = 50_000;

type Change = NonNullable<Awaited<ReturnType<typeof findChangeToHandle>>>;

interface Jobs {
  sendSoon: SendSoon;
  refundSoon: RefundSoon;
}

/** The safety net of every minute. */
export async function handleChanges(db: Db, jobs: Jobs): Promise<void> {
  const stopAt = Date.now() + runsForMs;
  for (const { id } of await findUnhandledChanges(db))
    await handleChange(db, jobs, id, stopAt);
}

/** It can run twice at once, or stop halfway: each order is its own transaction. */
export async function handleChange(
  db: Db,
  jobs: Jobs,
  changeId: string,
  stopAt = Date.now() + runsForMs,
): Promise<void> {
  const change = await findChangeToHandle(db, changeId);
  if (!change) return;
  const isCancelled = change.kind === "cancelled";
  // Who still has to hear it. After a cancellation also whoever pays for nothing now.
  const waiting = and(
    eq(order.musicEventId, change.musicEventId),
    inArray(order.orderStatus, ["paymentDue", "paid"]),
    isCancelled ? undefined : lt(order.toldMusicEventVersion, change.version),
  );
  // Before the orders, so an order that was made just now is found below.
  if (isCancelled) await withdrawInvitationsOf(db, change.musicEventId);
  const found = await db
    .select({ id: order.id })
    .from(order)
    // Nobody who holds without paying hears about a move: they hear it when they pay.
    .where(
      and(waiting, isCancelled ? undefined : eq(order.orderStatus, "paid")),
    )
    .orderBy(asc(order.id));
  let refunded = false;
  for (const { id } of found) {
    if (Date.now() >= stopAt) break;
    try {
      refunded = (await handleOrder(db, jobs.sendSoon, change, id)) || refunded;
    } catch (error) {
      // One order that fails must not keep the others waiting.
      log("error", "could not handle an order of a changed concert", {
        orderId: writeId("Order", id),
        error: errorText(error),
      });
    }
  }
  if (refunded) await jobs.refundSoon(db);
  // One statement, so that someone who takes a link right now is still seen (RFC-007).
  const links = isCancelled
    ? sql`exists (select 1 from ${ticketInvitation} where ${and(
        eq(ticketInvitation.musicEventId, change.musicEventId),
        eq(ticketInvitation.invitationStatus, "open"),
      )})`
    : sql`false`;
  const { rows } = await db.execute<{ isLeft: boolean }>(
    sql`select exists (select 1 from ${order} where ${waiting}) or ${links} as "isLeft"`,
  );
  if (!rows[0]!.isLeft)
    await markHandled(db, change.musicEventId, change.version);
}

/** True when money goes back. */
const handleOrder = (
  db: Db,
  sendSoon: SendSoon,
  change: Change,
  id: string,
): Promise<boolean> =>
  db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(order)
      .where(eq(order.id, id))
      // Someone is changing it right now: the next run finds it.
      .for("update", { skipLocked: true });
    if (!found) return false;
    const isCancelled = change.kind === "cancelled";
    const isTold = found.toldMusicEventVersion >= change.version;
    let refunded = false;
    if (isCancelled && found.orderStatus === "paymentDue") {
      // Also with an open payment: if it succeeds after all, it is refunded as a late one.
      await releaseOrder(transaction, id);
      await transaction
        .update(order)
        .set({ orderStatus: "cancelled", dateClosed: sql`now()` })
        .where(eq(order.id, id));
      return false;
    }
    if (found.orderStatus !== "paid" || (!isCancelled && isTold)) return false;
    // Someone who got money back for every ticket that they shared hears nothing more.
    const concerns = await hasTickets(transaction, id, { onlyGifts: true });
    const source = await findSource(transaction, id);
    if (isCancelled) {
      const valid = (await findTickets(transaction, [id])).filter(
        (one) => one.ticketStatus === "valid",
      );
      await returnAndRefund(
        transaction,
        id,
        valid.map((one) => one.id),
        "eventCancelled",
      );
      refunded = true;
      await transaction
        .update(refundRequest)
        .set({ requestStatus: "approved", dateDecided: sql`now()` })
        .where(
          and(
            eq(refundRequest.orderId, id),
            inArray(refundRequest.requestStatus, ["open", "inReview"]),
          ),
        );
    }
    if (concerns) await tellAboutChange(transaction, sendSoon, found, change);
    // Who gave this ticket away hears it too: their order may be closed by now.
    if (isCancelled && source && found.totalInCents === 0) {
      const [giver] = await transaction
        .select()
        .from(order)
        .where(eq(order.id, source.orderId));
      await tellAboutChange(transaction, sendSoon, giver!, change);
    }
    if (!isTold)
      await transaction
        .update(order)
        .set({ toldMusicEventVersion: change.version })
        .where(eq(order.id, id));
    return refunded;
  });
