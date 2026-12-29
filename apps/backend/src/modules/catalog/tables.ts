import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

// Milliseconds, as JavaScript keeps them: a cursor must hold the exact moment.
const moment = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 });

export const place = pgTable(
  "Place",
  {
    id: id(),
    name: text("name").notNull(),
    streetAddress: text("streetAddress").notNull(),
    addressLocality: text("addressLocality").notNull(),
    addressCountry: text("addressCountry").notNull(),
    timeZone: text("timeZone").notNull(),
    maximumAttendeeCapacity: integer("maximumAttendeeCapacity").notNull(),
  },
  (table) => [
    check("Place_capacity", sql`${table.maximumAttendeeCapacity} > 0`),
  ],
);

export const musicGroup = pgTable("MusicGroup", {
  id: id(),
  name: text("name").notNull(),
});

export const musicEvent = pgTable(
  "MusicEvent",
  {
    id: id(),
    organizerId: uuid("organizerId").notNull(),
    placeId: uuid("placeId")
      .notNull()
      .references(() => place.id),
    name: text("name").notNull(),
    doorTime: moment("doorTime"),
    startDate: moment("startDate").notNull(),
    endDate: moment("endDate"),
    datePublished: moment("datePublished"),
    eventStatus: text("eventStatus", {
      enum: ["scheduled", "postponed", "rescheduled", "cancelled"],
    }).notNull(),
    /** Goes up with every change of a draft, so nobody overwrites a colleague (RFC-004). */
    version: integer("version").notNull().default(1),
    /** Null for one of our own examples. */
    createdByUserId: uuid("createdByUserId"),
    /** Copied from its organiser. False: only someone with the link finds it. */
    isListed: boolean("isListed").notNull().default(false),
    /** From then on it is gone from the site. Null for an example. */
    expires: moment("expires"),
  },
  (table) => [
    index("MusicEvent_startDate_id").on(table.startDate, table.id),
    index("MusicEvent_organizerId").on(table.organizerId),
    check("MusicEvent_version", sql`${table.version} >= 1`),
    check(
      "MusicEvent_expires",
      sql`${table.expires} is null or ${table.createdByUserId} is not null`,
    ),
    check("MusicEvent_endDate", sql`${table.endDate} >= ${table.startDate}`),
    check(
      "MusicEvent_eventStatus",
      sql`${table.eventStatus} in ('scheduled', 'postponed', 'rescheduled', 'cancelled')`,
    ),
  ],
);

export const musicEventPerformer = pgTable(
  "MusicEventPerformer",
  {
    musicEventId: uuid("musicEventId")
      .notNull()
      .references(() => musicEvent.id),
    musicGroupId: uuid("musicGroupId")
      .notNull()
      .references(() => musicGroup.id),
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.musicEventId, table.musicGroupId] }),
    unique("MusicEventPerformer_position").on(
      table.musicEventId,
      table.position,
    ),
  ],
);

export const offer = pgTable(
  "Offer",
  {
    id: id(),
    musicEventId: uuid("musicEventId")
      .notNull()
      .references(() => musicEvent.id),
    name: text("name").notNull(),
    priceInCents: integer("priceInCents").notNull(),
    priceCurrency: text("priceCurrency").notNull(),
    validFrom: moment("validFrom").notNull(),
    validThrough: moment("validThrough"),
    offerStatus: text("offerStatus", {
      enum: ["active", "paused", "withdrawn"],
    }).notNull(),
  },
  (table) => [
    index("Offer_musicEventId").on(table.musicEventId),
    check("Offer_priceInCents", sql`${table.priceInCents} >= 0`),
    check(
      "Offer_validThrough",
      sql`${table.validThrough} >= ${table.validFrom}`,
    ),
    check(
      "Offer_offerStatus",
      sql`${table.offerStatus} in ('active', 'paused', 'withdrawn')`,
    ),
  ],
);
