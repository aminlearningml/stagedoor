import type { Db } from "../../database.ts";
import { message, notification } from "./tables.ts";

/** Saves the confirmation of a paid order, in the transaction that marks it as paid (ADR-002). */
export async function saveConfirmation(
  db: Db,
  {
    orderId,
    customerId,
    email,
  }: { orderId: string; customerId: string; email: string },
): Promise<void> {
  const [added] = await db
    .insert(notification)
    .values({
      recipientUserId: customerId,
      template: "orderPaid",
      subjectId: orderId,
    })
    .returning({ id: notification.id });
  await db.insert(message).values({
    notificationId: added!.id,
    channel: "email",
    toRecipient: email,
  });
}
