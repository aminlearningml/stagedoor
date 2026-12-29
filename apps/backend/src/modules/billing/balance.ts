// The money of an organiser: what comes in and what goes back (RFC-007, section 10).
import { and, desc, eq, isNull, lt } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { price } from "./money.ts";
import { balanceEntry } from "./tables.ts";

/** What a refund for a cancellation or a move costs the organiser, once per payment. */
const paymentCostInCents = 32;

/**
 * Which of these concerts are over long enough, or cancelled, with nothing left to decide.
 * Catalog and Orders know that, so the caller passes it in.
 */
export type FindReady = (
  db: Db,
  musicEventIds: string[],
) => Promise<ReadonlySet<string>>;

interface Source {
  organizerId: string;
  musicEventId: string;
  priceCurrency: string;
  sourceId: string;
}

/** A second entry for the same source changes nothing. */
async function add(
  db: Db,
  kind: "sale" | "refund" | "paymentCost",
  amountInCents: number,
  source: Source,
): Promise<void> {
  await db
    .insert(balanceEntry)
    .values({ ...source, kind, amountInCents })
    .onConflictDoNothing();
}

/** In the transaction that makes an order paid. The source is its payment. */
export async function addSale(
  db: Db,
  netInCents: number,
  source: Source,
): Promise<void> {
  if (netInCents > 0) await add(db, "sale", netInCents, source);
}

/** In the transaction that saves the refund, which is its source. */
export async function addRefund(
  db: Db,
  netInCents: number,
  source: Source,
): Promise<void> {
  if (netInCents > 0) await add(db, "refund", -netInCents, source);
}

/** The source is the payment, so it counts once. */
export const addPaymentCost = (db: Db, source: Source): Promise<void> =>
  add(db, "paymentCost", -paymentCostInCents, source);

/** Per currency: everything that isn't paid out, and what the next payout takes. */
export async function findBalances(
  db: Db,
  organizerId: string,
  findReady: FindReady,
) {
  const rows = await db
    .select()
    .from(balanceEntry)
    .where(
      and(
        eq(balanceEntry.organizerId, organizerId),
        isNull(balanceEntry.payoutId),
      ),
    );
  const ready = await findReady(db, [
    ...new Set(rows.map((row) => row.musicEventId)),
  ]);
  const sum = (entries: typeof rows) =>
    entries.reduce((total, one) => total + one.amountInCents, 0);
  return [...new Set(rows.map((row) => row.priceCurrency))]
    .toSorted()
    .map((priceCurrency) => {
      const own = rows.filter((row) => row.priceCurrency === priceCurrency);
      const totalInCents = sum(own);
      const readyInCents = sum(
        own.filter((row) => ready.has(row.musicEventId)),
      );
      return {
        priceCurrency,
        totalInCents,
        total: price(totalInCents),
        readyInCents,
        ready: price(readyInCents),
      };
    });
}

/** The newest first. One more than asked for tells whether there is a next page. */
export const findEntries = (
  db: Db,
  organizerId: string,
  after: string | undefined,
  limit: number,
) =>
  db
    .select()
    .from(balanceEntry)
    .where(
      and(
        eq(balanceEntry.organizerId, organizerId),
        after ? lt(balanceEntry.id, after) : undefined,
      ),
    )
    .orderBy(desc(balanceEntry.id))
    .limit(limit);
