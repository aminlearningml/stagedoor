import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

const moment = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 });

/** Each change adds a row, and the newest version counts (RFC-007, section 7). */
export const platformSettings = pgTable(
  "PlatformSettings",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    version: integer("version").notNull().unique("PlatformSettings_version"),
    languages: text("languages").array().notNull(),
    /** Hundredths of a percent: 400 is 4%. */
    feeBasisPoints: integer("feeBasisPoints").notNull(),
    /** Empty for the first row, which the migration made. */
    changedByUserId: uuid("changedByUserId"),
    reason: text("reason"),
  },
  (table) => [
    check(
      "PlatformSettings_feeBasisPoints",
      sql`${table.feeBasisPoints} between 0 and 2000`,
    ),
    check("PlatformSettings_languages", sql`'en' = any(${table.languages})`),
  ],
);

/** The fixed part of the fee, per ticket. */
export const currencyFee = pgTable(
  "CurrencyFee",
  {
    platformSettingsId: uuid("platformSettingsId")
      .notNull()
      .references(() => platformSettings.id),
    priceCurrency: text("priceCurrency").notNull(),
    feeInCents: integer("feeInCents").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.platformSettingsId, table.priceCurrency] }),
    check("CurrencyFee_feeInCents", sql`${table.feeInCents} between 0 and 500`),
  ],
);

/** Lowers our fee for every ticket, during a period. */
export const feePromotion = pgTable(
  "FeePromotion",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["percentage", "amount"] }).notNull(),
    value: integer("value").notNull(),
    priceCurrency: text("priceCurrency"),
    validFrom: moment("validFrom").notNull(),
    validThrough: moment("validThrough").notNull(),
    dateEnded: moment("dateEnded"),
  },
  (table) => [
    check("FeePromotion_kind", sql`${table.kind} in ('percentage', 'amount')`),
    check(
      "FeePromotion_value",
      sql`${table.value} > 0 and (${table.kind} <> 'percentage' or ${table.value} <= 100)`,
    ),
    check(
      "FeePromotion_priceCurrency",
      sql`(${table.kind} = 'amount') = (${table.priceCurrency} is not null)`,
    ),
    check(
      "FeePromotion_validThrough",
      sql`${table.validThrough} > ${table.validFrom}`,
    ),
  ],
);

/** The fee that a concert was published with. A concert keeps it. */
export const musicEventTerms = pgTable(
  "MusicEventTerms",
  {
    musicEventId: uuid("musicEventId").primaryKey(),
    organizerId: uuid("organizerId").notNull(),
    feeBasisPoints: integer("feeBasisPoints").notNull(),
    feeInCents: integer("feeInCents").notNull(),
  },
  (table) => [
    check(
      "MusicEventTerms_fee",
      sql`${table.feeBasisPoints} between 0 and 2000 and ${table.feeInCents} between 0 and 500`,
    ),
  ],
);

export const payoutAccount = pgTable(
  "PayoutAccount",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    organizerId: uuid("organizerId").notNull(),
    holderName: text("holderName").notNull(),
    /** Only the last four digits: we never keep the whole number. */
    maskedNumber: text("maskedNumber").notNull(),
    usableFrom: moment("usableFrom").notNull(),
    dateEnded: moment("dateEnded"),
  },
  (table) => [
    uniqueIndex("PayoutAccount_active")
      .on(table.organizerId)
      .where(sql`${table.dateEnded} is null`),
  ],
);

export const payout = pgTable(
  "Payout",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    organizerId: uuid("organizerId").notNull(),
    payoutAccountId: uuid("payoutAccountId")
      .notNull()
      .references(() => payoutAccount.id),
    /** All sales of many concerts together can pass the 21 million of an integer. */
    amountInCents: bigint("amountInCents", { mode: "number" }).notNull(),
    priceCurrency: text("priceCurrency").notNull(),
    payoutStatus: text("payoutStatus", { enum: ["open", "complete", "failed"] })
      .notNull()
      .default("open"),
    /** Part of the key at the provider, which keeps its answer to an old key. */
    attemptNumber: integer("attemptNumber").notNull().default(1),
    dateCompleted: moment("dateCompleted"),
  },
  (table) => [
    index("Payout_organizerId").on(table.organizerId),
    index("Payout_unfinished")
      .on(table.id)
      .where(sql`${table.payoutStatus} <> 'complete'`),
    check("Payout_amountInCents", sql`${table.amountInCents} > 0`),
    check(
      "Payout_payoutStatus",
      sql`${table.payoutStatus} in ('open', 'complete', 'failed')`,
    ),
    check(
      "Payout_dateCompleted",
      sql`(${table.payoutStatus} = 'complete') = (${table.dateCompleted} is not null)`,
    ),
  ],
);

/** The money of an organiser. Only added to; payoutId is set once. */
export const balanceEntry = pgTable(
  "BalanceEntry",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    organizerId: uuid("organizerId").notNull(),
    musicEventId: uuid("musicEventId").notNull(),
    kind: text("kind", { enum: ["sale", "refund", "paymentCost"] }).notNull(),
    amountInCents: integer("amountInCents").notNull(),
    priceCurrency: text("priceCurrency").notNull(),
    /** The payment of a sale or of its costs, or the refund. */
    sourceId: uuid("sourceId").notNull(),
    payoutId: uuid("payoutId").references(() => payout.id),
  },
  (table) => [
    unique("BalanceEntry_kind_sourceId").on(table.kind, table.sourceId),
    index("BalanceEntry_organizerId").on(table.organizerId, table.id),
    index("BalanceEntry_unpaid")
      .on(table.organizerId, table.priceCurrency)
      .where(sql`${table.payoutId} is null`),
    check(
      "BalanceEntry_amountInCents",
      sql`case ${table.kind} when 'sale' then ${table.amountInCents} > 0 else ${table.amountInCents} < 0 end`,
    ),
    check(
      "BalanceEntry_kind",
      sql`${table.kind} in ('sale', 'refund', 'paymentCost')`,
    ),
  ],
);
