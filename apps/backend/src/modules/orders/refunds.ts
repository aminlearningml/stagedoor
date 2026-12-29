// Sends the money back to the provider, in its own job (RFC-006, section 9).
import { asc, eq, and, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { writeId } from "../../ids.ts";
import { errorText, log } from "../../log.ts";
import type { PaymentProvider } from "../../payment-simulator.ts";
import { refund } from "./tables.ts";

/** A run stops after this, and the next one continues. */
const runsForMs = 50_000;
const atOnce = 20;

/** Open refunds first, the oldest first, and then the ones that failed. */
export async function finishRefunds(
  db: Db,
  provider: PaymentProvider,
): Promise<void> {
  const stopAt = Date.now() + runsForMs;
  const find = (refundStatus: "open" | "failed") =>
    db
      .select()
      .from(refund)
      .where(eq(refund.refundStatus, refundStatus))
      .orderBy(asc(refund.id));
  const open = await find("open");
  const failed = await find("failed");
  const rows = [...open, ...failed];
  for (
    let start = 0;
    start < rows.length && Date.now() < stopAt;
    start += atOnce
  )
    await Promise.all(
      rows.slice(start, start + atOnce).map((row) => send(db, provider, row)),
    );
}

/** Never throws. What didn't work now, the next run tries again. */
async function send(
  db: Db,
  provider: PaymentProvider,
  row: typeof refund.$inferSelect,
): Promise<void> {
  const { id, paymentId, amountInCents } = row;
  const fields = { refundId: writeId("Refund", id) };
  try {
    let { attemptNumber } = row;
    if (row.refundStatus === "failed") {
      // The provider keeps its answer to an ID, so a failed one needs the next number.
      const [again] = await db
        .update(refund)
        .set({ refundStatus: "open", attemptNumber: attemptNumber + 1 })
        .where(and(eq(refund.id, id), eq(refund.refundStatus, "failed")))
        .returning({ attemptNumber: refund.attemptNumber });
      // Another worker took it.
      if (!again) return;
      attemptNumber = again.attemptNumber;
    }
    const refundStatus = await provider.refund({
      id: `${writeId("Refund", id)}-${attemptNumber}`,
      paymentId: writeId("Payment", paymentId),
      amountInCents,
    });
    if (refundStatus === "failed") log("error", "a refund failed", fields);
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
  } catch (error) {
    log("error", "no answer about a refund", {
      ...fields,
      error: errorText(error),
    });
  }
}
