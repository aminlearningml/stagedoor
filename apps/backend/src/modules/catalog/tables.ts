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

/** The plan of a venue. It never changes: another plan is another seat map (RFC-006). */
export const seatMap = pgTable(
  "SeatMap",
  {
    id: id(),
    placeId: uuid("placeId")
      .notNull()
      .references(() => place.id),
    name: text("name").notNull(),
  },
  (table) => [index("SeatMap_placeId").on(table.placeId)],
);

/** A block of seats, or a standing area. */
export const seatMapArea = pgTable(
  "SeatMapArea",
  {
    id: id(),
    seatMapId: uuid("seatMapId")
      .notNull()
      .references(() => seatMap.id),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["standing", "seated"] }).notNull(),
    /** For a seated area, the number of its seats. */
    capacity: integer("capacity").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    unique("SeatMapArea_position").on(table.seatMapId, table.position),
    unique("SeatMapArea_name").on(table.seatMapId, table.name),
    check("SeatMapArea_kind", sql`${table.kind} in ('standing', 'seated')`),
    check("SeatMapArea_capacity", sql`${table.capacity} > 0`),
  ],
);

export const seat = pgTable(
  "Seat",
  {
    id: id(),
    seatMapAreaId: uuid("seatMapAreaId")
      .notNull()
      .references(() => seatMapArea.id),
    rowName: text("rowName").notNull(),
    seatNumber: integer("seatNumber").notNull(),
    /** The position on the plan of its area, in steps of one seat. */
    x: integer("x").notNull(),
    y: integer("y").notNull(),
    isAccessible: boolean("isAccessible").notNull().default(false),
  },
  (table) => [
    unique("Seat_row_number").on(
      table.seatMapAreaId,
      table.rowName,
      table.seatNumber,
    ),
  ],
);

export const musicEvent = pgTable(
  "MusicEvent",
  {
    id: id(),
    organizerId: uuid("organizerId").notNull(),
    placeId: uuid("placeId")
      .notNull()
      .references(() => place.id),
    name: text("name").notNull(),
    /** Null when the concert has no numbered seats. */
    seatMapId: uuid("seatMapId").references(() => seatMap.id),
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
    /** Null when the concert has no seat map. */
    seatMapAreaId: uuid("seatMapAreaId").references(() => seatMapArea.id),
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

/** A change after publishing that customers must hear about (RFC-006, section 8). */
export const musicEventChange = pgTable(
  "MusicEventChange",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    musicEventId: uuid("musicEventId")
      .notNull()
      .references(() => musicEvent.id),
    /** The version of the concert that this change made. */
    version: integer("version").notNull(),
    kind: text("kind", {
      enum: ["cancelled", "postponed", "rescheduled", "placeChanged"],
    }).notNull(),
    previousStartDate: moment("previousStartDate"),
    newStartDate: moment("newStartDate"),
    previousPlaceId: uuid("previousPlaceId").references(() => place.id),
    newPlaceId: uuid("newPlaceId").references(() => place.id),
    refundDeadlineDate: moment("refundDeadlineDate"),
    /** When everybody who had to hear it, or get money back, did. */
    dateHandled: moment("dateHandled"),
  },
  (table) => [
    unique("MusicEventChange_version").on(table.musicEventId, table.version),
    index("MusicEventChange_unhandled")
      .on(table.id)
      .where(sql`${table.dateHandled} is null`),
    check(
      "MusicEventChange_kind",
      sql`${table.kind} in ('cancelled', 'postponed', 'rescheduled', 'placeChanged')`,
    ),
  ],
);
