// The fee of each concert: agreed when it was published, or for a draft what it would be now.
import { and, gte, inArray, isNull, lte, or, sql, gt } from "drizzle-orm";
import type { Db } from "../../database.ts";
import {
  discountOn,
  feeOn,
  type Cut,
  type FeeRate,
  type Promotion,
} from "./price.ts";
import { currentSettings } from "./settings.ts";
import { feePromotion, musicEventTerms } from "./tables.ts";

/** A published concert without terms was never given a fee, so it has none. */
const noFee: FeeRate = { feeBasisPoints: 0, feeInCents: 0 };

/** The promotions that count at this moment, by the database's clock. */
const activePromotions = (db: Db): Promise<Promotion[]> =>
  db
    .select()
    .from(feePromotion)
    .where(
      and(
        lte(feePromotion.validFrom, sql`now()`),
        gte(feePromotion.validThrough, sql`now()`),
        or(
          isNull(feePromotion.dateEnded),
          gt(feePromotion.dateEnded, sql`now()`),
        ),
      ),
    );

export async function findPricing(db: Db, musicEventIds: string[]) {
  // One by one: a transaction has one connection.
  const terms = await db
    .select()
    .from(musicEventTerms)
    .where(inArray(musicEventTerms.musicEventId, musicEventIds));
  const settings = await currentSettings(db);
  const promotions = await activePromotions(db);
  const rateOf = (
    musicEventId: string,
    isPublished: boolean,
    priceCurrency: string,
  ): FeeRate => {
    if (isPublished)
      return terms.find((one) => one.musicEventId === musicEventId) ?? noFee;
    return {
      feeBasisPoints: settings.feeBasisPoints,
      feeInCents:
        settings.currencyFees.find((one) => one.priceCurrency === priceCurrency)
          ?.feeInCents ?? 0,
    };
  };
  return {
    rateOf,
    /** One ticket: the discount of the code, our fee, and what the customer pays. */
    ticket(
      concert: { id: string; isPublished: boolean },
      offer: { priceInCents: number; priceCurrency: string },
      code?: Cut,
    ) {
      const discountInCents = code ? discountOn(offer.priceInCents, code) : 0;
      const net = offer.priceInCents - discountInCents;
      const fee = feeOn(
        net,
        rateOf(concert.id, concert.isPublished, offer.priceCurrency),
        offer.priceCurrency,
        promotions,
      );
      return { discountInCents, ...fee, totalInCents: net + fee.feeInCents };
    },
  };
}
