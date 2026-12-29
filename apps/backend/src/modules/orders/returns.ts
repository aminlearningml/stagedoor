// The one way that tickets go back, and the money with them (RFC-006, section 9).
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { writeId } from "../../ids.ts";
import { addPaymentCost, addRefund } from "../billing/index.ts";
import { findTickets, returnTickets } from "../inventory/index.ts";
import { order, orderItem, payment, refund, refundItem } from "./tables.ts";

const total = (amounts: number[]): number =>
  amounts.reduce((sum, one) => sum + one, 0);

/** In the caller's transaction, after the lock on the order. */
export async function returnAndRefund(
  db: Db,
  orderId: string,
  ticketIds: string[],
  reason: "eventCancelled" | "eventMoved" | "requested",
): Promise<void> {
  const returned = await returnTickets(db, ticketIds);
  const lines = await db
    .select()
    .from(orderItem)
    .where(eq(orderItem.orderId, orderId));
  // Our fee goes back too, except when the customer asks (RFC-007, section 9).
  const items = returned.map(({ ticketId, orderItemId }) => {
    const line = lines.find((one) => one.id === orderItemId);
    if (!line)
      throw new Error(
        `A ticket of another order than ${writeId("Order", orderId)}`,
      );
    const netInCents = line.priceInCents - line.discountInCents;
    const feeInCents = reason === "requested" ? 0 : line.feeInCents;
    return {
      ticketId,
      netInCents,
      feeInCents,
      priceInCents: netInCents + feeInCents,
    };
  });
  const amountInCents = total(items.map((one) => one.priceInCents));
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
      .values({
        paymentId: paid.id,
        amountInCents,
        feeInCents: total(items.map((one) => one.feeInCents)),
        reason,
      })
      .returning({ id: refund.id });
    await db.insert(refundItem).values(
      items.map(({ ticketId, priceInCents, feeInCents }) => ({
        ticketId,
        priceInCents,
        feeInCents,
        refundId: added!.id,
      })),
    );
    const [found] = await db.select().from(order).where(eq(order.id, orderId));
    const { organizerId, musicEventId, priceCurrency } = found!;
    const source = { organizerId, musicEventId, priceCurrency };
    await addRefund(db, total(items.map((one) => one.netInCents)), {
      ...source,
      sourceId: added!.id,
    });
    // The payment can't be had back from the provider: the organiser carries its costs.
    if (reason !== "requested")
      await addPaymentCost(db, { ...source, sourceId: paid.id });
  }
  const tickets = await findTickets(db, [orderId]);
  if (tickets.every((one) => one.ticketStatus === "cancelled"))
    await db
      .update(order)
      .set({ orderStatus: "cancelled", dateClosed: sql`now()` })
      .where(eq(order.id, orderId));
}
