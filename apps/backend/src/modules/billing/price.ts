// What one ticket costs (RFC-007, section 8). Whole cents, and only here.

export interface FeeRate {
  /** Hundredths of a percent: 400 is 4%. */
  feeBasisPoints: number;
  /** The fixed part. */
  feeInCents: number;
}

/** A percentage, or an amount of cents. */
export interface Cut {
  kind: "percentage" | "amount";
  value: number;
}

export interface Promotion extends Cut {
  name: string;
  /** Only for an amount. */
  priceCurrency: string | null;
}

/** A discount code never brings a price below this. */
const lowestPriceInCents = 100;

/** Rounds half up. The numbers are never below zero. */
const part = (cents: number, share: number, of: number): number =>
  Math.round((cents * share) / of);

export function discountOn(priceInCents: number, code: Cut): number {
  const wanted =
    code.kind === "percentage"
      ? part(priceInCents, code.value, 100)
      : code.value;
  return Math.max(0, Math.min(wanted, priceInCents - lowestPriceInCents));
}

/**
 * Our fee on what the organiser gets for a ticket. Of the promotions, the one that lowers it
 * most counts: they are never added up.
 */
export function feeOn(
  netInCents: number,
  rate: FeeRate,
  priceCurrency: string,
  promotions: readonly Promotion[],
): { feeInCents: number; promotionName: string | null } {
  const full =
    netInCents === 0
      ? 0
      : part(netInCents, rate.feeBasisPoints, 10_000) + rate.feeInCents;
  let best = { feeInCents: full, promotionName: null as string | null };
  for (const one of promotions) {
    if (one.kind === "amount" && one.priceCurrency !== priceCurrency) continue;
    const feeInCents =
      one.kind === "percentage"
        ? part(full, 100 - one.value, 100)
        : Math.max(0, full - one.value);
    if (feeInCents < best.feeInCents)
      best = { feeInCents, promotionName: one.name };
  }
  return best;
}
