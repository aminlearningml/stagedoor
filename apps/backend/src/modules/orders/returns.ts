// The one way that tickets go back, and the money with them (RFC-006, section 9).
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { writeId } from "../../ids.ts";
import { addPaymentCost, addRefund } from "../billing/index.ts";
import { returnTickets } from "../inventory/index.ts";
import { order, orderItem, payment, refund, refundItem } from "./tables.ts";
import { findSource, hasTickets } from "./transfers.ts";

const total = (amounts: number[]): number =>
  amounts.reduce((sum, one) => sum + one, 0);

/**
 * In the caller's transaction, after the lock on the order. For a ticket that a customer gave
 * away, the money goes to that customer, who paid (RFC-007, section 9).
 */
export async function returnAndRefund(
  db: Db,
  orderId: string,
  ticketIds: string[],
  reason: "eventCancelled" | "eventMoved" | "requested",
): Promise<{ refundId: string; giverOrderId: string } | undefined> {
  const source = await findSource(db, orderId);
  // The friend's order first, and then the one of the customer (section 11).
  if (source) await lock(db, source.orderId);
  let returned = await returnTickets(db, ticketIds);
  const [own] = await db.select().from(order).where(eq(order.id, orderId));
  const isGift = !!source && own!.totalInCents === 0;
  const paidOrderId = isGift ? source.orderId : orderId;
  // The refund names the ticket that was paid for.
  if (isGift)
    returned = returned.map(() => ({
      ticketId: source.ticketId,
      orderItemId: source.orderItemId,
    }));
  const refundId = await refundTickets(db, paidOrderId, returned, reason);
  // The payment can't be had back from the provider: the organiser carries its costs, once.
  // For a shared ticket only those of the first payment: we carry the second one.
  if (refundId && reason !== "requested") {
    const { organizerId, musicEventId, priceCurrency } = own!;
    const [first] = await db
      .select({ id: payment.id })
      .from(payment)
      .where(completeOf(source?.orderId ?? orderId));
    await addPaymentCost(db, {
      organizerId,
      musicEventId,
      priceCurrency,
      sourceId: first!.id,
    });
  }
  await closeWhenEmpty(db, orderId);
  if (source) await closeWhenEmpty(db, source.orderId);
  return refundId && isGift
    ? { refundId, giverOrderId: source.orderId }
    : undefined;
}

/** A friend paid for this ticket, so the customer gets all that they paid for it. */
export async function refundShared(
  db: Db,
  orderId: string,
  ticket: { ticketId: string; orderItemId: string },
): Promise<void> {
  await refundTickets(db, orderId, [ticket], "ticketShared");
}

const lock = (db: Db, orderId: string) =>
  db
    .select({ id: order.id })
    .from(order)
    .where(eq(order.id, orderId))
    .for("update");

const completeOf = (orderId: string) =>
  and(eq(payment.orderId, orderId), eq(payment.paymentStatus, "complete"));

/** Saves the refund of these tickets on the payment of their order. */
async function refundTickets(
  db: Db,
  orderId: string,
  tickets: { ticketId: string; orderItemId: string }[],
  reason: "eventCancelled" | "eventMoved" | "requested" | "ticketShared",
): Promise<string | undefined> {
  const lines = await db
    .select()
    .from(orderItem)
    .where(eq(orderItem.orderId, orderId));
  // Our fee goes back too, except when the customer asks (RFC-007, section 9).
  const items = tickets.map(({ ticketId, orderItemId }) => {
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
  if (amountInCents === 0) return undefined;
  // The database refuses more than was paid.
  const [paid] = await db
    .update(payment)
    .set({
      refundedInCents: sql`${payment.refundedInCents} + ${amountInCents}`,
    })
    .where(completeOf(orderId))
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
  await addRefund(db, total(items.map((one) => one.netInCents)), {
    organizerId,
    musicEventId,
    priceCurrency,
    sourceId: added!.id,
  });
  return added!.id;
}

/** Also the order of a customer whose friends gave back all that came from it. */
async function closeWhenEmpty(db: Db, orderId: string): Promise<void> {
  if (await hasTickets(db, orderId, { onlyGifts: false })) return;
  await db
    .update(order)
    .set({ orderStatus: "cancelled", dateClosed: sql`now()` })
    .where(and(eq(order.id, orderId), eq(order.orderStatus, "paid")));
}
