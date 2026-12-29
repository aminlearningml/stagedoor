import { and, eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { revokeLinks, saveEmail } from "../identity/index.ts";
import { resendConfirmation, type SendSoon } from "../notifications/index.ts";
import { isOf } from "./queries.ts";
import { order } from "./tables.ts";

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
    // The old address may belong to someone else.
    await revokeLinks(transaction, orderId);
    await saveEmail(transaction, found.customerId, email);
  });
}
