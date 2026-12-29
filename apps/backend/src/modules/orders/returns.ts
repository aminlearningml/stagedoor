// The one way that tickets go back, and the money with them (RFC-006, section 9).
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { writeId } from "../../ids.ts";
import { findTickets, returnTickets } from "../inventory/index.ts";
import { order, orderItem, payment, refund, refundItem } from "./tables.ts";

/** In the caller's transaction, after the lock on the order. */
export async function returnAndRefund(
  db: Db,
  orderId: string,
  ticketIds: string[],
  reason: "eventCancelled" | "eventMoved" | "requested",
): Promise<void> {
  const returned = await returnTickets(db, ticketIds);
  const lines = await db
    .select({ id: orderItem.id, priceInCents: orderItem.priceInCents })
    .from(orderItem)
    .where(eq(orderItem.orderId, orderId));
  const items = returned.map(({ ticketId, orderItemId }) => {
    const line = lines.find((one) => one.id === orderItemId);
    if (!line)
      throw new Error(
        `A ticket of another order than ${writeId("Order", orderId)}`,
      );
    return { ticketId, priceInCents: line.priceInCents };
  });
  const amountInCents = items.reduce((sum, one) => sum + one.priceInCents, 0);
  if (amountInCents > 0) {
    // The database refuses more than was paid.
    const [paid] = await db
      .update(payment)
      .set({
        refundedInCents: sql`${payment.refundedInCents} + ${amountInCents}`,
      })
      .where(
        and(
          eq(payment.orderId, orderId),
          eq(payment.paymentStatus, "complete"),
        ),
      )
      .returning({ id: payment.id });
    if (!paid)
      throw new Error(`${writeId("Order", orderId)} has no complete payment`);
    const [added] = await db
      .insert(refund)
      .values({ paymentId: paid.id, amountInCents, reason })
      .returning({ id: refund.id });
    await db
      .insert(refundItem)
      .values(items.map((item) => ({ ...item, refundId: added!.id })));
  }
  const tickets = await findTickets(db, [orderId]);
  if (tickets.every((one) => one.ticketStatus === "cancelled"))
    await db
      .update(order)
      .set({ orderStatus: "cancelled", dateClosed: sql`now()` })
      .where(eq(order.id, orderId));
}
