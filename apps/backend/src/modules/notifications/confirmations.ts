import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type { Confirmation } from "../../generated/graphql.ts";
import type { SendSoon } from "./send.ts";
import { message, mostSends, notification } from "./tables.ts";

const isConfirmationOf = (orderIds: string[]) =>
  and(
    eq(notification.template, "orderPaid"),
    inArray(notification.subjectId, orderIds),
  );

/** Saves the confirmation of a paid order, in the transaction that marks it as paid (ADR-002). */
export async function saveConfirmation(
  db: Db,
  sendSoon: SendSoon,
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
  const [saved] = await db
    .insert(message)
    .values({
      notificationId: added!.id,
      channel: "email",
      toRecipient: email,
    })
    .returning({ id: message.id });
  await sendSoon(db, saved!.id);
}

const canGoAgain = (row: typeof message.$inferSelect): boolean =>
  row.messageStatus === "bounced" || row.messageStatus === "failed";

/** Saves the email for a new password, in the transaction of its request (RFC-005). */
export async function savePasswordReset(
  db: Db,
  sendSoon: SendSoon,
  {
    recipientUserId,
    requestId,
    email,
  }: { recipientUserId: string; requestId: string; email: string },
): Promise<void> {
  const [added] = await db
    .insert(notification)
    .values({
      recipientUserId,
      template: "passwordReset",
      subjectId: requestId,
    })
    .returning({ id: notification.id });
  const [saved] = await db
    .insert(message)
    .values({
      notificationId: added!.id,
      channel: "email",
      toRecipient: email,
    })
    .returning({ id: message.id });
  await sendSoon(db, saved!.id);
}

/** What happened to the confirmation of each of these orders, by the ID of the order. */
export async function findConfirmations(
  db: Db,
  orderIds: string[],
): Promise<Map<string, Confirmation>> {
  const rows = await db
    .select()
    .from(message)
    .innerJoin(notification, eq(notification.id, message.notificationId))
    .where(isConfirmationOf(orderIds));
  return new Map(
    rows.map(({ Message: row, Notification: { subjectId } }) => [
      subjectId,
      {
        toRecipient: row.toRecipient,
        messageStatus: row.messageStatus,
        isResendable: canGoAgain(row) && row.sendNumber < mostSends,
      },
    ]),
  );
}

/**
 * Puts the confirmation in line again, for another address. The caller checks whose order it is,
 * and ends the old links in the same transaction.
 */
export async function resendConfirmation(
  db: Db,
  sendSoon: SendSoon,
  { orderId, email }: { orderId: string; email: string },
): Promise<void> {
  const [found] = await db
    .select()
    .from(message)
    .innerJoin(notification, eq(notification.id, message.notificationId))
    .where(isConfirmationOf([orderId]))
    .for("update", { of: message });
  if (!found) throw refusal("notFound", "This order has no confirmation yet");
  const { id, sendNumber } = found.Message;
  if (!canGoAgain(found.Message))
    throw refusal("alreadySent", "The email is on its way or delivered");
  if (sendNumber >= mostSends)
    throw refusal("resendLimit", "You can't send this email again");
  await db
    .update(message)
    .set({
      toRecipient: email,
      messageStatus: "queued",
      sendNumber: sendNumber + 1,
      attempts: 0,
      nextAttemptDate: sql`now()`,
      dateSent: null,
    })
    .where(eq(message.id, id));
  await sendSoon(db, id);
}

/** Gives every email about these that isn't sent yet another address. */
export async function redirectUnsent(
  db: Db,
  subjectIds: string[],
  email: string,
): Promise<void> {
  await db
    .update(message)
    .set({ toRecipient: email })
    .where(
      and(
        inArray(message.messageStatus, ["queued", "sending"]),
        inArray(
          message.notificationId,
          db
            .select({ id: notification.id })
            .from(notification)
            .where(inArray(notification.subjectId, subjectIds)),
        ),
      ),
    );
}

/** Saves an email about an order, once per person, subject and cause (RFC-006, section 10). */
export async function saveOrderEmail(
  db: Db,
  sendSoon: SendSoon,
  {
    recipientUserId,
    template,
    subjectId,
    causeId,
    email,
  }: {
    recipientUserId: string;
    template:
      | "musicEventCancelled"
      | "musicEventPostponed"
      | "musicEventMoved"
      | "refundDecided"
      | "ticketShared"
      | "giftRefunded";
    subjectId: string;
    causeId?: string;
    email: string;
  },
): Promise<void> {
  const [added] = await db
    .insert(notification)
    .values({ recipientUserId, template, subjectId, causeId: causeId ?? null })
    .onConflictDoNothing()
    .returning({ id: notification.id });
  if (!added) return;
  const [saved] = await db
    .insert(message)
    .values({ notificationId: added.id, channel: "email", toRecipient: email })
    .returning({ id: message.id });
  await sendSoon(db, saved!.id);
}
