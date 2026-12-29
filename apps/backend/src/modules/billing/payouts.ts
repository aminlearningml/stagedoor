// Paying organisers, after the concert (RFC-007, section 10).
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { wrongField } from "../../errors.ts";
import type { SetPayoutAccountInput } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { errorText, log } from "../../log.ts";
import type { PaymentProvider } from "../../payment-simulator.ts";
import {
  checkText,
  findOrganizerStanding,
  saveAuditEntry,
} from "../identity/index.ts";
import type { FindReady } from "./balance.ts";
import { price } from "./money.ts";
import { balanceEntry, payout, payoutAccount } from "./tables.ts";

/** A new account waits, so who takes over a sign-in can't get the next payout at once. */
const newAccountWaitDays = 3;

const asAccount = (row: typeof payoutAccount.$inferSelect) => ({
  holderName: row.holderName,
  maskedNumber: row.maskedNumber,
  usableFrom: row.usableFrom,
});

export async function findPayoutAccount(db: Db, organizerId: string) {
  const [found] = await db
    .select()
    .from(payoutAccount)
    .where(
      and(
        eq(payoutAccount.organizerId, organizerId),
        isNull(payoutAccount.dateEnded),
      ),
    );
  return found ? asAccount(found) : null;
}

/** The newest 100. */
export async function findPayouts(db: Db, organizerId: string) {
  const rows = await db
    .select()
    .from(payout)
    .where(eq(payout.organizerId, organizerId))
    .orderBy(desc(payout.id))
    .limit(100);
  return rows.map((row) => ({ ...row, amount: price(row.amountInCents) }));
}

/** The caller must have checked the permission. */
export async function setPayoutAccount(
  db: Db,
  userId: string,
  organizerId: string,
  input: Omit<SetPayoutAccountInput, "organizerId">,
) {
  const holderName = checkText("holderName", input.holderName, {
    min: 2,
    max: 100,
  });
  // Anything else is refused, so no real number gets in.
  if (!/^TEST\d{8}$/.test(input.accountNumber))
    throw wrongField("accountNumber", "Make one up: TEST and 8 digits");
  return db.transaction(async (transaction) => {
    // One after the other, so there is never more than one active account.
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`payoutAccount ${organizerId}`}, 0))`,
    );
    const replaced = await transaction
      .select({ id: payoutAccount.id })
      .from(payoutAccount)
      .where(eq(payoutAccount.organizerId, organizerId))
      .limit(1);
    await transaction
      .update(payoutAccount)
      .set({ dateEnded: sql`now()` })
      .where(
        and(
          eq(payoutAccount.organizerId, organizerId),
          isNull(payoutAccount.dateEnded),
        ),
      );
    const wait = replaced.length > 0 ? newAccountWaitDays : 0;
    const [added] = await transaction
      .insert(payoutAccount)
      .values({
        organizerId,
        holderName,
        maskedNumber: `****${input.accountNumber.slice(-4)}`,
        usableFrom: sql`now() + make_interval(days => ${wait})`,
      })
      .returning();
    await saveAuditEntry(transaction, {
      userId,
      organizerId,
      action: "PayoutAccount.changed",
      subjectId: added!.id,
    });
    return asAccount(added!);
  });
}

/** It can run twice at once: the lock on the account lets one through at a time. */
export async function makePayouts(db: Db, findReady: FindReady): Promise<void> {
  const waiting = await db
    .selectDistinct({
      organizerId: balanceEntry.organizerId,
      priceCurrency: balanceEntry.priceCurrency,
    })
    .from(balanceEntry)
    .where(isNull(balanceEntry.payoutId));
  for (const one of waiting) {
    try {
      await makePayout(db, findReady, one.organizerId, one.priceCurrency);
    } catch (error) {
      if (error instanceof NothingToPay) continue;
      // One organiser that fails must not keep the others waiting.
      log("error", "could not make a payout", {
        organizerId: writeId("Organization", one.organizerId),
        error: errorText(error),
      });
    }
  }
}

/** Undoes the transaction: a debt stays for the next time. */
class NothingToPay extends Error {}

const makePayout = (
  db: Db,
  findReady: FindReady,
  organizerId: string,
  priceCurrency: string,
): Promise<void> =>
  db.transaction(async (transaction) => {
    const [account] = await transaction
      .select({
        id: payoutAccount.id,
        isUsable: sql<boolean>`${payoutAccount.usableFrom} <= now()`,
      })
      .from(payoutAccount)
      .where(
        and(
          eq(payoutAccount.organizerId, organizerId),
          isNull(payoutAccount.dateEnded),
        ),
      )
      .for("update");
    if (!account?.isUsable) return;
    if ((await findOrganizerStanding(transaction, organizerId)).isBlocked)
      return;
    const own = and(
      eq(balanceEntry.organizerId, organizerId),
      eq(balanceEntry.priceCurrency, priceCurrency),
      isNull(balanceEntry.payoutId),
    );
    const concerts = await transaction
      .selectDistinct({ id: balanceEntry.musicEventId })
      .from(balanceEntry)
      .where(own);
    const ready = await findReady(
      transaction,
      concerts.map((one) => one.id),
    );
    if (ready.size === 0) return;
    // Locked and then added up, so the payout is exactly the sum of its entries.
    const taken = await transaction
      .select({ id: balanceEntry.id, amount: balanceEntry.amountInCents })
      .from(balanceEntry)
      .where(and(own, inArray(balanceEntry.musicEventId, [...ready])))
      .orderBy(asc(balanceEntry.id))
      .for("update");
    const amountInCents = taken.reduce((sum, one) => sum + one.amount, 0);
    if (amountInCents <= 0) throw new NothingToPay();
    const [added] = await transaction
      .insert(payout)
      .values({
        organizerId,
        payoutAccountId: account.id,
        amountInCents,
        priceCurrency,
      })
      .returning({ id: payout.id });
    await transaction
      .update(balanceEntry)
      .set({ payoutId: added!.id })
      // As one parameter: a query takes at most 65,535, and a large concert has more sales.
      .where(
        sql`${balanceEntry.id} = any(${sql.param(taken.map((one) => one.id))}::uuid[])`,
      );
  });

/** Open payouts first, and then the ones that failed. */
export async function sendPayouts(
  db: Db,
  provider: PaymentProvider,
): Promise<void> {
  const rows = await db
    .select()
    .from(payout)
    .where(sql`${payout.payoutStatus} <> 'complete'`)
    .orderBy(desc(sql`${payout.payoutStatus} = 'open'`), asc(payout.id))
    .limit(100);
  for (const row of rows) await send(db, provider, row);
}

/** Never throws. What didn't work now, the next run tries again. */
async function send(
  db: Db,
  provider: PaymentProvider,
  row: typeof payout.$inferSelect,
): Promise<void> {
  const { id, amountInCents, priceCurrency } = row;
  const fields = { payoutId: writeId("Payout", id) };
  try {
    const { isBlocked } = await db.transaction((transaction) =>
      findOrganizerStanding(transaction, row.organizerId),
    );
    if (isBlocked) return;
    let { attemptNumber } = row;
    if (row.payoutStatus === "failed") {
      // The provider keeps its answer to an ID, so a failed one needs the next number.
      const [again] = await db
        .update(payout)
        .set({ payoutStatus: "open", attemptNumber: attemptNumber + 1 })
        .where(and(eq(payout.id, id), eq(payout.payoutStatus, "failed")))
        .returning({ attemptNumber: payout.attemptNumber });
      // Another worker took it.
      if (!again) return;
      attemptNumber = again.attemptNumber;
    }
    const payoutStatus = await provider.payout({
      id: `${writeId("Payout", id)}-${attemptNumber}`,
      amountInCents,
      priceCurrency,
    });
    if (payoutStatus === "failed") log("error", "a payout failed", fields);
    await db
      .update(payout)
      .set({
        payoutStatus,
        ...(payoutStatus === "complete" && { dateCompleted: sql`now()` }),
      })
      .where(
        and(
          eq(payout.id, id),
          eq(payout.payoutStatus, "open"),
          eq(payout.attemptNumber, attemptNumber),
        ),
      );
  } catch (error) {
    log("error", "no answer about a payout", {
      ...fields,
      error: errorText(error),
    });
  }
}
