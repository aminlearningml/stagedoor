import { eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import {
  confirmHold,
  findTicketPlaces,
  moveTicket,
} from "../inventory/index.ts";
import {
  saveConfirmation,
  saveOrderEmail,
  type SendSoon,
} from "../notifications/index.ts";
import { findEmail } from "../identity/index.ts";
import { refundShared } from "./returns.ts";
import { order } from "./tables.ts";
import { emailOf } from "./tell.ts";
import { findSource } from "./transfers.ts";

/**
 * Makes the tickets of an order, and sends the confirmation: after a payment, and for a gift.
 * In the caller's transaction, after the lock on the order. False when the tickets aren't held
 * any more, and then nothing changes.
 */
export async function completeOrder(
  db: Db,
  sendSoon: SendSoon,
  found: { id: string; customerId: string },
): Promise<boolean> {
  // A ticket of a customer: it moves to this order. Their order is locked after this one.
  const source = await findSource(db, found.id);
  if (source) {
    await db
      .select({ id: order.id })
      .from(order)
      .where(eq(order.id, source.orderId))
      .for("update");
    const [now] = await findTicketPlaces(db, [source.ticketId]);
    if (now!.ticketStatus !== "valid") return false;
  }
  if (!(await confirmHold(db, found.id))) return false;
  await db
    .update(order)
    .set({ orderStatus: "paid" })
    .where(eq(order.id, found.id));
  await saveConfirmation(db, sendSoon, {
    orderId: found.id,
    customerId: found.customerId,
    email: await findEmail(db, found.customerId),
  });
  if (source) await handOver(db, sendSoon, source, found.id);
  return true;
}

/** The old ticket ends, the customer gets their money back when the friend paid, and hears it. */
async function handOver(
  db: Db,
  sendSoon: SendSoon,
  source: NonNullable<Awaited<ReturnType<typeof findSource>>>,
  friendOrderId: string,
): Promise<void> {
  await moveTicket(db, source.ticketId, friendOrderId);
  const [friend] = await db
    .select({ totalInCents: order.totalInCents })
    .from(order)
    .where(eq(order.id, friendOrderId));
  if (friend!.totalInCents > 0) await refundShared(db, source.orderId, source);
  const [giver] = await db
    .select({ id: order.id, customerId: order.customerId })
    .from(order)
    .where(eq(order.id, source.orderId));
  await saveOrderEmail(db, sendSoon, {
    recipientUserId: giver!.customerId,
    template: "ticketShared",
    subjectId: source.invitationId,
    email: await emailOf(db, giver!),
  });
}
