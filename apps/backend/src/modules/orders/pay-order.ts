import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { writeId } from "../../ids.ts";
import { inGroups } from "../../in-groups.ts";
import { errorText, log } from "../../log.ts";
import type {
  PaymentOutcome,
  PaymentProvider,
  PaymentResult,
} from "../../payment-simulator.ts";
import { addSale } from "../billing/index.ts";
import { findConcertState } from "../catalog/index.ts";
import { findEmail, findKnownAccount, saveEmail } from "../identity/index.ts";
import { confirmHold } from "../inventory/index.ts";
import { saveConfirmation, type SendSoon } from "../notifications/index.ts";
import { isOf } from "./queries.ts";
import { tellAboutChange } from "./tell.ts";
import { order, orderItem, payment, refund } from "./tables.ts";

/**
 * Pays for a held order. It returns without an error as long as the order is still being
 * paid: the payment of the order says what happened.
 */
export async function payOrder(
  db: Db,
  provider: PaymentProvider,
  sendSoon: SendSoon,
  customerId: string,
  {
    orderId,
    email,
    outcome,
  }: { orderId: string; email: string; outcome: PaymentOutcome },
): Promise<void> {
  const attempt = await db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(order)
      .where(and(eq(order.id, orderId), isOf(customerId)))
      .for("update");
    if (!found) throw refusal("notFound", "We can't find this order");
    // An unpaid order always has its hold: both end in the same transaction.
    if (found.orderStatus !== "paymentDue")
      throw refusal(
        "orderClosed",
        "This order isn't waiting for payment any more",
      );
    // A second click. The first one is still being answered.
    if (await hasOpenPayment(transaction, orderId)) return undefined;
    await saveEmail(transaction, found.customerId, email);
    // Only now, and never again: the browser of the guest knows an account with this address.
    if (found.customerId === customerId && !found.accountId) {
      const accountId = await findKnownAccount(transaction, customerId, email);
      if (accountId)
        await transaction
          .update(order)
          .set({ accountId })
          .where(eq(order.id, orderId));
    }
    const [added] = await transaction
      .insert(payment)
      .values({ orderId, amountInCents: found.totalInCents })
      .returning({ id: payment.id });
    return {
      id: added!.id,
      amountInCents: found.totalInCents,
      priceCurrency: found.priceCurrency,
    };
  });
  if (!attempt) return;

  // No transaction is open while we wait. If anything goes wrong from here, the payment stays
  // open, and the job finds out what happened.
  await orLog("no answer about a payment", attempt.id, async () => {
    const result = await provider.pay({
      ...attempt,
      id: writeId("Payment", attempt.id),
      outcome,
    });
    await finishPayment(db, sendSoon, attempt.id, result);
  });
}

/** Whether we don't know yet what happened to a payment. Lock the order before asking. */
export async function hasOpenPayment(
  db: Db,
  orderId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: payment.id })
    .from(payment)
    .where(and(eq(payment.orderId, orderId), eq(payment.paymentStatus, "open")))
    .limit(1);
  return rows.length > 0;
}

/** Handles a definite answer about a payment. It can run twice: only the first one counts. */
async function finishPayment(
  db: Db,
  sendSoon: SendSoon,
  id: string,
  result: PaymentResult,
): Promise<void> {
  await db.transaction(async (transaction) => {
    // The order's own row first, as every step that changes an order (ADR-004).
    const [found] = await transaction
      .select({
        id: order.id,
        customerId: order.customerId,
        musicEventId: order.musicEventId,
        toldMusicEventVersion: order.toldMusicEventVersion,
        organizerId: order.organizerId,
        priceCurrency: order.priceCurrency,
      })
      .from(order)
      .where(
        inArray(
          order.id,
          transaction
            .select({ orderId: payment.orderId })
            .from(payment)
            .where(eq(payment.id, id)),
        ),
      )
      .for("update");
    const [ended] = await transaction
      .update(payment)
      .set({
        paymentStatus: result === "paid" ? "complete" : result,
        dateEnded: sql`now()`,
      })
      .where(and(eq(payment.id, id), eq(payment.paymentStatus, "open")))
      .returning({ amountInCents: payment.amountInCents });
    if (!found || !ended || result !== "paid") return;

    const lines = await transaction
      .select()
      .from(orderItem)
      .where(eq(orderItem.orderId, found.id));
    const ofAll = (cents: (line: (typeof lines)[number]) => number) =>
      lines.reduce((sum, line) => sum + cents(line) * line.orderQuantity, 0);
    const concert = await findConcertState(transaction, found.musicEventId);
    const change = concert?.lastChange;
    if (!(await confirmHold(transaction, found.id))) {
      // Too late: the tickets are back on sale. The job sends the money back.
      const isCancelled = concert?.eventStatus === "cancelled";
      await transaction.insert(refund).values({
        paymentId: id,
        amountInCents: ended.amountInCents,
        feeInCents: ofAll((line) => line.feeInCents),
        reason: isCancelled ? "eventCancelled" : "latePayment",
      });
      await transaction
        .update(payment)
        .set({ refundedInCents: ended.amountInCents })
        .where(eq(payment.id, id));
      if (isCancelled && change)
        await tellAboutChange(transaction, sendSoon, found, change);
      return;
    }
    await transaction
      .update(order)
      .set({ orderStatus: "paid" })
      .where(eq(order.id, found.id));
    const { organizerId, musicEventId, priceCurrency } = found;
    await addSale(
      transaction,
      ofAll((line) => line.priceInCents - line.discountInCents),
      { organizerId, musicEventId, priceCurrency, sourceId: id },
    );
    await saveConfirmation(transaction, sendSoon, {
      orderId: found.id,
      customerId: found.customerId,
      email: await findEmail(transaction, found.customerId),
    });
    // The concert changed while they held the tickets. A cancellation is for its own job,
    // which also gives the money back.
    if (
      change &&
      change.version > found.toldMusicEventVersion &&
      change.kind !== "cancelled"
    ) {
      await tellAboutChange(transaction, sendSoon, found, change);
      await transaction
        .update(order)
        .set({ toldMusicEventVersion: change.version })
        .where(eq(order.id, found.id));
    }
  });
}

/** Finds out what happened to every payment that has been open for more than a minute. */
export async function finishOpenPayments(
  db: Db,
  provider: PaymentProvider,
  sendSoon: SendSoon,
): Promise<void> {
  const open = await db
    .select({ id: payment.id })
    .from(payment)
    .where(
      and(
        eq(payment.paymentStatus, "open"),
        sql`${payment.dateCreated} < now() - interval '1 minute'`,
      ),
    )
    .orderBy(asc(payment.id));
  await inGroups(open, ({ id }) =>
    orLog("still no answer about a payment", id, async () =>
      finishPayment(
        db,
        sendSoon,
        id,
        await provider.settle(writeId("Payment", id)),
      ),
    ),
  );
}

/** Never throws. What didn't work now, the next run of the job tries again. */
async function orLog(
  message: string,
  paymentId: string,
  work: () => Promise<void>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    log("error", message, {
      paymentId: writeId("Payment", paymentId),
      error: errorText(error),
    });
  }
}
