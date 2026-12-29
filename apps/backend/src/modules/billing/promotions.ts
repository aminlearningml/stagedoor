import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type {
  FeePromotion,
  StartFeePromotionInput,
} from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { checkText, saveAuditEntry } from "../identity/index.ts";
import { currentSettings } from "./settings.ts";
import { feePromotion } from "./tables.ts";

export const findPromotions = (db: Db): Promise<FeePromotion[]> =>
  db.select().from(feePromotion).orderBy(desc(feePromotion.id)).limit(100);

/** The caller must have checked the permission. */
export async function startPromotion(
  db: Db,
  userId: string,
  input: StartFeePromotionInput,
): Promise<FeePromotion> {
  const name = checkText("name", input.name, { min: 2, max: 60 });
  const { kind, value, validFrom, validThrough } = input;
  const priceCurrency = input.priceCurrency ?? null;
  if (value < 1 || (kind === "percentage" && value > 100) || value > 100_000)
    throw wrongField(
      "value",
      kind === "percentage" ? "From 1 to 100" : "From 1 to 100000",
    );
  if (validThrough <= validFrom)
    throw wrongField("validThrough", "It must end after it starts");
  return db.transaction(async (transaction) => {
    const { currencyFees } = await currentSettings(transaction);
    if (
      kind === "percentage"
        ? priceCurrency !== null
        : !currencyFees.some((one) => one.priceCurrency === priceCurrency)
    )
      throw wrongField(
        "priceCurrency",
        kind === "percentage"
          ? "Leave this out for a percentage"
          : "Choose a currency that has a fee",
      );
    const [added] = await transaction
      .insert(feePromotion)
      .values({ name, kind, value, priceCurrency, validFrom, validThrough })
      .returning();
    await saveAuditEntry(transaction, {
      userId,
      action: "FeePromotion.started",
      subjectId: added!.id,
    });
    return added!;
  });
}

/** Ending twice changes nothing. */
export async function endPromotion(
  db: Db,
  userId: string,
  readableId: string,
): Promise<FeePromotion> {
  const id = readId("FeePromotion", readableId);
  const notFound = refusal("notFound", "We can't find this promotion");
  if (!id) throw notFound;
  return db.transaction(async (transaction) => {
    const [ended] = await transaction
      .update(feePromotion)
      .set({ dateEnded: sql`now()` })
      .where(and(eq(feePromotion.id, id), isNull(feePromotion.dateEnded)))
      .returning();
    if (ended) {
      await saveAuditEntry(transaction, {
        userId,
        action: "FeePromotion.ended",
        subjectId: id,
      });
      return ended;
    }
    const [found] = await transaction
      .select()
      .from(feePromotion)
      .where(eq(feePromotion.id, id));
    if (!found) throw notFound;
    return found;
  });
}

/** For the demo data: a promotion that is over, so a new environment has the normal fee. */
export async function addEndedPromotion(db: Db, now: Date): Promise<void> {
  const day = 86_400_000;
  await db.insert(feePromotion).values({
    name: "Opening week",
    kind: "percentage",
    value: 50,
    validFrom: new Date(now.getTime() - 14 * day),
    validThrough: new Date(now.getTime() - 7 * day),
  });
}
