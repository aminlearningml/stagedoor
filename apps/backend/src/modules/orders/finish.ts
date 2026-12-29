import { eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { confirmHold } from "../inventory/index.ts";
import { saveConfirmation, type SendSoon } from "../notifications/index.ts";
import { findEmail } from "../identity/index.ts";
import { order } from "./tables.ts";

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
  return true;
}
