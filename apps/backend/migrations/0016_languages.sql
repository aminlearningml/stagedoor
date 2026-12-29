ALTER TABLE "User" ADD COLUMN "language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
-- Dutch has all its texts now (RFC-007, step 19). Nothing is overwritten: a new version of the
-- settings, with the same fees.
WITH now AS (
  SELECT "id", "version", "languages", "feeBasisPoints" FROM "PlatformSettings" ORDER BY "version" DESC LIMIT 1
), added AS (
  INSERT INTO "PlatformSettings" ("version", "languages", "feeBasisPoints")
  SELECT "version" + 1, array_append("languages", 'nl'), "feeBasisPoints" FROM now
  RETURNING "id"
)
INSERT INTO "CurrencyFee" ("platformSettingsId", "priceCurrency", "feeInCents")
SELECT added."id", fee."priceCurrency", fee."feeInCents"
FROM added CROSS JOIN now JOIN "CurrencyFee" fee ON fee."platformSettingsId" = now."id";
