import { and, eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { revokeLinks, saveEmail } from "../identity/index.ts";
import {
  redirectUnsent,
  resendConfirmation,
  type SendSoon,
} from "../notifications/index.ts";
import { isOf } from "./queries.ts";
import { order, refundRequest } from "./tables.ts";

/** Sends the confirmation to another address, after it bounced or failed (RFC-003). */
export async function sendConfirmationAgain(
  db: Db,
  sendSoon: SendSoon,
  customerId: string,
  { orderId, email }: { orderId: string; email: string },
): Promise<void> {
  await db.transaction(async (transaction) => {
    const [found] = await transaction
      .select({ id: order.id, customerId: order.customerId })
      .from(order)
      .where(and(eq(order.id, orderId), isOf(customerId)));
    if (!found) throw refusal("notFound", "We can't find this order");
    // It locks the message, so no attempt can make a new link to the old address after this.
    await resendConfirmation(transaction, sendSoon, { orderId, email });
    // Also the emails about a change or a refund that still wait, before their links end.
    const requests = await transaction
      .select({ id: refundRequest.id })
      .from(refundRequest)
      .where(eq(refundRequest.orderId, orderId));
    await redirectUnsent(
      transaction,
      [orderId, ...requests.map((one) => one.id)],
      email,
    );
    // The old address may belong to someone else.
    await revokeLinks(transaction, orderId);
    await saveEmail(transaction, found.customerId, email);
  });
}
