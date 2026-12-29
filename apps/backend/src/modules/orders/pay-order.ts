import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { writeId } from "../../ids.ts";
import { errorText, log } from "../../log.ts";
import type {
  PaymentOutcome,
  PaymentProvider,
  PaymentResult,
} from "../../payment-simulator.ts";
import { findEmail, saveEmail } from "../identity/index.ts";
import { confirmHold } from "../inventory/index.ts";
import { saveConfirmation } from "../notifications/index.ts";
import { order, payment, refund } from "./tables.ts";

/**
 * Pays for a held order. It returns without an error as long as the order is still being
 * paid: the payment of the order says what happened.
 */
export async function payOrder(
  db: Db,
  provider: PaymentProvider,
  customerId: string,
  {
    orderId,
    email,
    outcome,
  }: { orderId: string; email: string; outcome: PaymentOutcome },
): Promise<void> {
  // Only made-up addresses, so we never send anything to a real inbox.
  if (!/^[a-z0-9._+-]{1,64}@example\.com$/i.test(email))
    throw refusal("invalidInput", "Use an address that ends in @example.com");

  const attempt = await db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(order)
      .where(and(eq(order.id, orderId), eq(order.customerId, customerId)))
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
    await saveEmail(transaction, customerId, email);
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
    await finishPayment(db, attempt.id, result);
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
  id: string,
  result: PaymentResult,
): Promise<void> {
  await db.transaction(async (transaction) => {
    // The order's own row first, as every step that changes an order (ADR-004).
    const [found] = await transaction
      .select({ id: order.id, customerId: order.customerId })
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

    if (!(await confirmHold(transaction, found.id))) {
      // Too late: the tickets are back on sale. The job sends the money back.
      await transaction
        .insert(refund)
        .values({ paymentId: id, amountInCents: ended.amountInCents });
      return;
    }
    await transaction
      .update(order)
      .set({ orderStatus: "paid" })
      .where(eq(order.id, found.id));
    await saveConfirmation(transaction, {
      orderId: found.id,
      customerId: found.customerId,
      email: await findEmail(transaction, found.customerId),
    });
  });
}

/** Finds out what happened to every payment that has been open for more than a minute. */
export async function finishOpenPayments(
  db: Db,
  provider: PaymentProvider,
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
      finishPayment(db, id, await provider.settle(writeId("Payment", id))),
    ),
  );
}

/** Sends back the money of every payment that came too late. */
export async function finishRefunds(
  db: Db,
  provider: PaymentProvider,
): Promise<void> {
  // The provider keeps its answer to an ID, so a refund that failed needs the next number.
  await db
    .update(refund)
    .set({
      refundStatus: "open",
      attemptNumber: sql`${refund.attemptNumber} + 1`,
    })
    .where(eq(refund.refundStatus, "failed"));
  const open = await db
    .select()
    .from(refund)
    .where(eq(refund.refundStatus, "open"))
    .orderBy(asc(refund.id));
  await inGroups(open, ({ id, paymentId, amountInCents, attemptNumber }) =>
    orLog("no answer about a refund", paymentId, async () => {
      const refundStatus = await provider.refund({
        id: `${writeId("Refund", id)}-${attemptNumber}`,
        paymentId: writeId("Payment", paymentId),
        amountInCents,
      });
      if (refundStatus === "failed")
        log("error", "a refund failed", { refundId: writeId("Refund", id) });
      await db
        .update(refund)
        .set({
          refundStatus,
          ...(refundStatus === "complete" && { dateCompleted: sql`now()` }),
        })
        .where(
          and(
            eq(refund.id, id),
            eq(refund.refundStatus, "open"),
            eq(refund.attemptNumber, attemptNumber),
          ),
        );
    }),
  );
}

/** Whether the work was done. If not, the next run of the job tries again. */
async function orLog(
  message: string,
  paymentId: string,
  work: () => Promise<void>,
): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    log("error", message, {
      paymentId: writeId("Payment", paymentId),
      error: errorText(error),
    });
    return false;
  }
}

/** A few at once. It stops when a whole group gets no answer: then the provider is down. */
async function inGroups<Row>(
  rows: Row[],
  work: (row: Row) => Promise<boolean>,
): Promise<void> {
  const size = 5;
  for (let start = 0; start < rows.length; start += size) {
    const group = rows.slice(start, start + size);
    const done = await Promise.all(group.map(work));
    if (group.length === size && !done.includes(true)) return;
  }
}
