import { asc, desc, eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type {
  ChangePlatformSettingsInput,
  PlatformSettings,
} from "../../generated/graphql.ts";
import { checkText, saveAuditEntry } from "../identity/index.ts";
import { currencyFee, musicEventTerms, platformSettings } from "./tables.ts";

/** Only languages that have all their texts. */
const translated = ["en"];

export async function currentSettings(db: Db): Promise<PlatformSettings> {
  const [newest] = await db
    .select()
    .from(platformSettings)
    .orderBy(desc(platformSettings.version))
    .limit(1);
  if (!newest) throw new Error("The settings are missing");
  const currencyFees = await db
    .select()
    .from(currencyFee)
    .where(eq(currencyFee.platformSettingsId, newest.id))
    .orderBy(asc(currencyFee.priceCurrency));
  return { ...newest, currencyFees };
}

/** Saves the fee of this moment for a concert that is being published. */
export async function saveTerms(
  db: Db,
  concert: {
    musicEventId: string;
    organizerId: string;
    priceCurrency: string;
  },
): Promise<void> {
  const { feeBasisPoints, currencyFees } = await currentSettings(db);
  const fixed = currencyFees.find(
    (one) => one.priceCurrency === concert.priceCurrency,
  );
  if (!fixed)
    throw refusal(
      "notReady",
      `There is no fee for ${concert.priceCurrency} yet`,
    );
  await db.insert(musicEventTerms).values({
    musicEventId: concert.musicEventId,
    organizerId: concert.organizerId,
    feeBasisPoints,
    feeInCents: fixed.feeInCents,
  });
}

/** The caller must have checked the permission. */
export async function changeSettings(
  db: Db,
  userId: string,
  input: ChangePlatformSettingsInput,
): Promise<PlatformSettings> {
  const reason = checkText("reason", input.reason, { min: 5, max: 500 });
  const { feeBasisPoints, currencyFees } = input;
  const languages = [...new Set(input.languages)];
  if (
    !languages.includes("en") ||
    languages.some((one) => !translated.includes(one))
  )
    throw wrongField(
      "languages",
      `Choose from: ${translated.join(", ")}. en always stays`,
    );
  if (feeBasisPoints < 0 || feeBasisPoints > 2000)
    throw wrongField("feeBasisPoints", "From 0 to 2000, which is 20%");
  for (const [index, fee] of currencyFees.entries()) {
    const field = `currencyFees.${index}`;
    if (!/^[A-Z]{3}$/.test(fee.priceCurrency))
      throw wrongField(`${field}.priceCurrency`, "Use a code such as EUR");
    if (fee.feeInCents < 0 || fee.feeInCents > 500)
      throw wrongField(`${field}.feeInCents`, "From 0 to 500");
  }
  const currencies = currencyFees.map((one) => one.priceCurrency);
  if (new Set(currencies).size < currencies.length)
    throw wrongField("currencyFees", "Name each currency once");

  return db.transaction(async (transaction) => {
    const now = await currentSettings(transaction);
    const changedMeanwhile = refusal(
      "changedMeanwhile",
      "A colleague changed the settings",
    );
    if (now.version !== input.version) throw changedMeanwhile;
    if (now.currencyFees.some((one) => !currencies.includes(one.priceCurrency)))
      throw wrongField(
        "currencyFees",
        "A currency that has a fee can't be left out",
      );
    const [added] = await transaction
      .insert(platformSettings)
      .values({
        version: now.version + 1,
        languages,
        feeBasisPoints,
        changedByUserId: userId,
        reason,
      })
      // A colleague saved the same version just now.
      .onConflictDoNothing()
      .returning({ id: platformSettings.id });
    if (!added) throw changedMeanwhile;
    await transaction.insert(currencyFee).values(
      currencyFees.map(({ priceCurrency, feeInCents }) => ({
        platformSettingsId: added.id,
        priceCurrency,
        feeInCents,
      })),
    );
    await saveAuditEntry(transaction, {
      userId,
      reason,
      action: "PlatformSettings.changed",
      subjectId: added.id,
    });
    return currentSettings(transaction);
  });
}
