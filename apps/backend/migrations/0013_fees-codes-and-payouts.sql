CREATE TABLE "BalanceEntry" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"organizerId" uuid NOT NULL,
	"musicEventId" uuid NOT NULL,
	"kind" text NOT NULL,
	"amountInCents" integer NOT NULL,
	"priceCurrency" text NOT NULL,
	"sourceId" uuid NOT NULL,
	"payoutId" uuid,
	CONSTRAINT "BalanceEntry_kind_sourceId" UNIQUE("kind","sourceId"),
	CONSTRAINT "BalanceEntry_amountInCents" CHECK (case "BalanceEntry"."kind" when 'sale' then "BalanceEntry"."amountInCents" > 0 else "BalanceEntry"."amountInCents" < 0 end),
	CONSTRAINT "BalanceEntry_kind" CHECK ("BalanceEntry"."kind" in ('sale', 'refund', 'paymentCost'))
);
--> statement-breakpoint
CREATE TABLE "CurrencyFee" (
	"platformSettingsId" uuid NOT NULL,
	"priceCurrency" text NOT NULL,
	"feeInCents" integer NOT NULL,
	CONSTRAINT "CurrencyFee_platformSettingsId_priceCurrency_pk" PRIMARY KEY("platformSettingsId","priceCurrency"),
	CONSTRAINT "CurrencyFee_feeInCents" CHECK ("CurrencyFee"."feeInCents" between 0 and 500)
);
--> statement-breakpoint
CREATE TABLE "FeePromotion" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"value" integer NOT NULL,
	"priceCurrency" text,
	"validFrom" timestamp (3) with time zone NOT NULL,
	"validThrough" timestamp (3) with time zone NOT NULL,
	"dateEnded" timestamp (3) with time zone,
	CONSTRAINT "FeePromotion_kind" CHECK ("FeePromotion"."kind" in ('percentage', 'amount')),
	CONSTRAINT "FeePromotion_value" CHECK ("FeePromotion"."value" > 0 and ("FeePromotion"."kind" <> 'percentage' or "FeePromotion"."value" <= 100)),
	CONSTRAINT "FeePromotion_priceCurrency" CHECK (("FeePromotion"."kind" = 'amount') = ("FeePromotion"."priceCurrency" is not null)),
	CONSTRAINT "FeePromotion_validThrough" CHECK ("FeePromotion"."validThrough" > "FeePromotion"."validFrom")
);
--> statement-breakpoint
CREATE TABLE "MusicEventTerms" (
	"musicEventId" uuid PRIMARY KEY NOT NULL,
	"organizerId" uuid NOT NULL,
	"feeBasisPoints" integer NOT NULL,
	"feeInCents" integer NOT NULL,
	CONSTRAINT "MusicEventTerms_fee" CHECK ("MusicEventTerms"."feeBasisPoints" between 0 and 2000 and "MusicEventTerms"."feeInCents" between 0 and 500)
);
--> statement-breakpoint
CREATE TABLE "Payout" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"organizerId" uuid NOT NULL,
	"payoutAccountId" uuid NOT NULL,
	"amountInCents" integer NOT NULL,
	"priceCurrency" text NOT NULL,
	"payoutStatus" text DEFAULT 'open' NOT NULL,
	"attemptNumber" integer DEFAULT 1 NOT NULL,
	"dateCompleted" timestamp (3) with time zone,
	CONSTRAINT "Payout_amountInCents" CHECK ("Payout"."amountInCents" > 0),
	CONSTRAINT "Payout_payoutStatus" CHECK ("Payout"."payoutStatus" in ('open', 'complete', 'failed')),
	CONSTRAINT "Payout_dateCompleted" CHECK (("Payout"."payoutStatus" = 'complete') = ("Payout"."dateCompleted" is not null))
);
--> statement-breakpoint
CREATE TABLE "PayoutAccount" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"organizerId" uuid NOT NULL,
	"holderName" text NOT NULL,
	"maskedNumber" text NOT NULL,
	"usableFrom" timestamp (3) with time zone NOT NULL,
	"dateEnded" timestamp (3) with time zone
);
--> statement-breakpoint
CREATE TABLE "PlatformSettings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"version" integer NOT NULL,
	"languages" text[] NOT NULL,
	"feeBasisPoints" integer NOT NULL,
	"changedByUserId" uuid,
	"reason" text,
	CONSTRAINT "PlatformSettings_version" UNIQUE("version"),
	CONSTRAINT "PlatformSettings_feeBasisPoints" CHECK ("PlatformSettings"."feeBasisPoints" between 0 and 2000),
	CONSTRAINT "PlatformSettings_languages" CHECK ('en' = any("PlatformSettings"."languages"))
);
--> statement-breakpoint
CREATE TABLE "DiscountCode" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"dateCreated" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"musicEventId" uuid NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"value" integer NOT NULL,
	"validFrom" timestamp (3) with time zone NOT NULL,
	"validThrough" timestamp (3) with time zone,
	"maximumUses" integer NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"discountStatus" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "DiscountCode_musicEventId_code" UNIQUE("musicEventId","code"),
	CONSTRAINT "DiscountCode_code" CHECK ("DiscountCode"."code" = upper("DiscountCode"."code")),
	CONSTRAINT "DiscountCode_kind" CHECK ("DiscountCode"."kind" in ('percentage', 'amount')),
	CONSTRAINT "DiscountCode_value" CHECK ("DiscountCode"."value" > 0 and ("DiscountCode"."kind" <> 'percentage' or "DiscountCode"."value" <= 90)),
	CONSTRAINT "DiscountCode_uses" CHECK ("DiscountCode"."uses" between 0 and "DiscountCode"."maximumUses"),
	CONSTRAINT "DiscountCode_discountStatus" CHECK ("DiscountCode"."discountStatus" in ('active', 'paused'))
);
--> statement-breakpoint
ALTER TABLE "AuditEntry" DROP CONSTRAINT "AuditEntry_subjectKind";--> statement-breakpoint
ALTER TABLE "ReservationItem" ADD COLUMN "discountInCents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "Order" ADD COLUMN "discountCodeId" uuid;--> statement-breakpoint
ALTER TABLE "OrderItem" ADD COLUMN "discountInCents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "OrderItem" ADD COLUMN "feeInCents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "Refund" ADD COLUMN "feeInCents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "RefundItem" ADD COLUMN "feeInCents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "BalanceEntry" ADD CONSTRAINT "BalanceEntry_payoutId_Payout_id_fk" FOREIGN KEY ("payoutId") REFERENCES "public"."Payout"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "CurrencyFee" ADD CONSTRAINT "CurrencyFee_platformSettingsId_PlatformSettings_id_fk" FOREIGN KEY ("platformSettingsId") REFERENCES "public"."PlatformSettings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_payoutAccountId_PayoutAccount_id_fk" FOREIGN KEY ("payoutAccountId") REFERENCES "public"."PayoutAccount"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "BalanceEntry_organizerId" ON "BalanceEntry" USING btree ("organizerId","id");--> statement-breakpoint
CREATE INDEX "BalanceEntry_unpaid" ON "BalanceEntry" USING btree ("organizerId","priceCurrency") WHERE "BalanceEntry"."payoutId" is null;--> statement-breakpoint
CREATE INDEX "Payout_organizerId" ON "Payout" USING btree ("organizerId");--> statement-breakpoint
CREATE INDEX "Payout_unfinished" ON "Payout" USING btree ("id") WHERE "Payout"."payoutStatus" <> 'complete';--> statement-breakpoint
CREATE UNIQUE INDEX "PayoutAccount_active" ON "PayoutAccount" USING btree ("organizerId") WHERE "PayoutAccount"."dateEnded" is null;--> statement-breakpoint
ALTER TABLE "Order" ADD CONSTRAINT "Order_discountCodeId_DiscountCode_id_fk" FOREIGN KEY ("discountCodeId") REFERENCES "public"."DiscountCode"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "AuditEntry" ADD CONSTRAINT "AuditEntry_subjectKind" CHECK ("AuditEntry"."subjectKind" in ('MusicEvent', 'Offer', 'User', 'Organization', 'RefundRequest', 'PlatformSettings', 'FeePromotion', 'PayoutAccount', 'DiscountCode'));--> statement-breakpoint
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_discountInCents" CHECK ("OrderItem"."discountInCents" between 0 and "OrderItem"."priceInCents");--> statement-breakpoint
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_feeInCents" CHECK ("OrderItem"."feeInCents" >= 0 and ("OrderItem"."feeInCents" = 0 or "OrderItem"."priceInCents" > "OrderItem"."discountInCents"));--> statement-breakpoint
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_feeInCents" CHECK ("Refund"."feeInCents" between 0 and "Refund"."amountInCents");--> statement-breakpoint
ALTER TABLE "RefundItem" ADD CONSTRAINT "RefundItem_feeInCents" CHECK ("RefundItem"."feeInCents" between 0 and "RefundItem"."priceInCents");--> statement-breakpoint
-- The program can't work without these, so they are no demo data (RFC-007, section 7).
WITH first AS (
  INSERT INTO "PlatformSettings" ("version", "languages", "feeBasisPoints") VALUES (1, '{en}', 400) RETURNING "id"
)
INSERT INTO "CurrencyFee" ("platformSettingsId", "priceCurrency", "feeInCents")
SELECT "id", c, 99 FROM first CROSS JOIN (VALUES ('EUR'), ('GBP'), ('USD')) AS currencies (c);--> statement-breakpoint
INSERT INTO "Permission" ("name") VALUES ('PlatformSettings.view'), ('PlatformSettings.edit'), ('PlatformIncome.view'), ('Payout.view'), ('PayoutAccount.edit'), ('DiscountCode.edit');--> statement-breakpoint
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r CROSS JOIN "Permission" p
WHERE (r."name" IN ('support', 'admin') AND p."name" = 'PlatformSettings.view')
  OR (r."name" = 'admin' AND p."name" IN ('PlatformSettings.edit', 'PlatformIncome.view', 'Payout.view'))
  OR (r."name" = 'owner' AND p."name" IN ('Payout.view', 'PayoutAccount.edit', 'DiscountCode.edit'))
  OR (r."name" = 'staff' AND p."name" = 'DiscountCode.edit');--> statement-breakpoint
-- What was sold before has no fee: a published concert keeps its prices.
INSERT INTO "MusicEventTerms" ("musicEventId", "organizerId", "feeBasisPoints", "feeInCents")
SELECT "id", "organizerId", 0, 0 FROM "MusicEvent" WHERE "datePublished" IS NOT NULL;--> statement-breakpoint
-- The money of every order that was paid, and of every ticket that went back. A payment that
-- came too late was never a sale.
INSERT INTO "BalanceEntry" ("dateCreated", "organizerId", "musicEventId", "kind", "amountInCents", "priceCurrency", "sourceId")
SELECT p."dateEnded", o."organizerId", o."musicEventId", 'sale', o."totalInCents", o."priceCurrency", p."id"
FROM "Payment" p JOIN "Order" o ON o."id" = p."orderId"
WHERE p."paymentStatus" = 'complete' AND o."totalInCents" > 0 AND EXISTS (
  SELECT 1 FROM "Reservation" r WHERE r."orderId" = o."id" AND r."reservationStatus" = 'confirmed'
);--> statement-breakpoint
INSERT INTO "BalanceEntry" ("dateCreated", "organizerId", "musicEventId", "kind", "amountInCents", "priceCurrency", "sourceId")
SELECT r."dateCreated", o."organizerId", o."musicEventId", 'refund', -r."amountInCents", o."priceCurrency", r."id"
FROM "Refund" r JOIN "Payment" p ON p."id" = r."paymentId" JOIN "Order" o ON o."id" = p."orderId"
WHERE EXISTS (SELECT 1 FROM "RefundItem" i WHERE i."refundId" = r."id");
