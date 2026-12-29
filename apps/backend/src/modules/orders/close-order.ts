import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { writeId } from "../../ids.ts";
import { errorText, log } from "../../log.ts";
import { findLateHolds } from "../inventory/index.ts";
import { hasOpenPayment } from "./pay-order.ts";
import { isOf } from "./queries.ts";
import { releaseOrder } from "./release.ts";
import { order } from "./tables.ts";

/** How long a late hold waits for the answer about an open payment. */
const extraMinutes = 5;

/** Lets go of a hold: its tickets are back on sale at once. */
export async function cancelOrder(
  db: Db,
  customerId: string,
  id: string,
): Promise<void> {
  await db.transaction(async (transaction) => {
    // The order's own row first, as every step that changes an order (ADR-004).
    const [found] = await transaction
      .select({ orderStatus: order.orderStatus })
      .from(order)
      .where(and(eq(order.id, id), isOf(customerId)))
      .for("update");
    if (!found) throw refusal("notFound", "We can't find this order");
    if (
      found.orderStatus === "paymentDue" &&
      (await hasOpenPayment(transaction, id))
    )
      throw refusal("paymentOpen", "We're still checking your payment");
    if (
      found.orderStatus !== "paymentDue" ||
      !(await releaseOrder(transaction, id))
    )
      throw refusal(
        "orderClosed",
        "This order isn't waiting for payment any more",
      );
    await close(transaction, id, "cancelled");
  });
}

/**
 * Gives back the tickets of every hold whose time is up, one order at a time. It can run twice
 * at once, or stop halfway: the next run does the rest.
 */
export async function expireLateOrders(db: Db): Promise<number> {
  let expired = 0;
  for (const id of await findLateHolds(db)) {
    try {
      if (await expire(db, id)) expired += 1;
    } catch (error) {
      // One order that fails must not keep the others from expiring.
      log("error", "could not release a late hold", {
        orderId: writeId("Order", id),
        error: errorText(error),
      });
    }
  }
  if (expired > 0) log("info", "released late holds", { expired });
  return expired;
}

const expire = (db: Db, id: string): Promise<boolean> =>
  db.transaction(async (transaction) => {
    const [found] = await transaction
      .select({ orderStatus: order.orderStatus })
      .from(order)
      .where(eq(order.id, id))
      // Someone is changing it right now. If it is still late, the next run finds it.
      .for("update", { skipLocked: true });
    if (found?.orderStatus !== "paymentDue") return false;
    // Otherwise a slow answer could cost someone their tickets (RFC-002).
    const ifLateForMinutes = (await hasOpenPayment(transaction, id))
      ? extraMinutes
      : 0;
    if (!(await releaseOrder(transaction, id, { ifLateForMinutes })))
      return false;
    await close(transaction, id, "expired");
    return true;
  });

const close = (db: Db, id: string, orderStatus: "cancelled" | "expired") =>
  db
    .update(order)
    .set({ orderStatus, dateClosed: sql`now()` })
    .where(eq(order.id, id));
