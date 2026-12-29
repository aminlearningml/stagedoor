import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const moment = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 });

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

/** The places that one or more ticket types draw from, such as 5,000 standing. */
export const stockPool = pgTable(
  "StockPool",
  {
    id: id(),
    musicEventId: uuid("musicEventId").notNull(),
    name: text("name").notNull(),
    /** The area of the seat map that these places are. Null without a seat map. */
    seatMapAreaId: uuid("seatMapAreaId"),
    capacity: integer("capacity").notNull(),
    available: integer("available").notNull(),
  },
  (table) => [
    index("StockPool_musicEventId").on(table.musicEventId),
    check(
      "StockPool_available",
      sql`${table.available} between 0 and ${table.capacity}`,
    ),
  ],
);

/** The counter of one offer, with its own limit. */
export const stock = pgTable(
  "Stock",
  {
    id: id(),
    offerId: uuid("offerId").notNull().unique("Stock_offerId"),
    musicEventId: uuid("musicEventId").notNull(),
    stockPoolId: uuid("stockPoolId")
      .notNull()
      .references(() => stockPool.id),
    capacity: integer("capacity").notNull(),
    available: integer("available").notNull(),
    /** Stopped for good when its concert is cancelled: no new hold gets in. */
    stockStatus: text("stockStatus", { enum: ["open", "stopped"] })
      .notNull()
      .default("open"),
  },
  (table) => [
    check(
      "Stock_stockStatus",
      sql`${table.stockStatus} in ('open', 'stopped')`,
    ),
    index("Stock_musicEventId").on(table.musicEventId),
    check(
      "Stock_available",
      sql`${table.available} between 0 and ${table.capacity}`,
    ),
  ],
);

/** Holds the tickets of one order while someone pays. */
export const reservation = pgTable(
  "Reservation",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    /** Empty while a link holds the tickets and nobody took them (RFC-007, section 11). */
    orderId: uuid("orderId").unique("Reservation_orderId"),
    ticketInvitationId: uuid("ticketInvitationId").unique(
      "Reservation_ticketInvitationId",
    ),
    reservationStatus: text("reservationStatus", {
      enum: ["hold", "confirmed", "released"],
    })
      .notNull()
      .default("hold"),
    expires: moment("expires").notNull(),
    /** A friend takes over a ticket that exists (RFC-007): it holds no place or seat itself. */
    isTransfer: boolean("isTransfer").notNull().default(false),
    dateEnded: moment("dateEnded"),
  },
  (table) => [
    // Only for the job that looks for late holds, so without the ones that ended.
    index("Reservation_expires")
      .on(table.expires)
      .where(sql`${table.reservationStatus} = 'hold'`),
    check(
      "Reservation_owner",
      sql`${table.orderId} is not null or ${table.ticketInvitationId} is not null`,
    ),
    check(
      "Reservation_reservationStatus",
      sql`${table.reservationStatus} in ('hold', 'confirmed', 'released')`,
    ),
    check(
      "Reservation_dateEnded",
      sql`(${table.reservationStatus} = 'hold') = (${table.dateEnded} is null)`,
    ),
  ],
);

/** How many tickets of one type a reservation holds. */
export const reservationItem = pgTable(
  "ReservationItem",
  {
    id: id(),
    reservationId: uuid("reservationId")
      .notNull()
      .references(() => reservation.id),
    stockId: uuid("stockId")
      .notNull()
      .references(() => stock.id),
    /** Empty while there is no order. */
    orderItemId: uuid("orderItemId").unique("ReservationItem_orderItemId"),
    quantity: integer("quantity").notNull(),
    /** Per ticket, of a discount code. It lowers the income of the organiser (RFC-007). */
    discountInCents: integer("discountInCents").notNull().default(0),
  },
  (table) => [
    index("ReservationItem_reservationId").on(table.reservationId),
    // To count what is held of a ticket type.
    index("ReservationItem_stockId").on(table.stockId),
    check("ReservationItem_quantity", sql`${table.quantity} between 1 and 10`),
  ],
);

/** A seat that someone holds or has. Nothing is saved for a free one (RFC-006). */
export const seatAllocation = pgTable(
  "SeatAllocation",
  {
    id: id(),
    musicEventId: uuid("musicEventId").notNull(),
    seatId: uuid("seatId").notNull(),
    reservationItemId: uuid("reservationItemId")
      .notNull()
      .references(() => reservationItem.id),
    /** The ticket with the same position gets this seat. */
    position: integer("position").notNull(),
    /** When the seat became free again. */
    dateReleased: moment("dateReleased"),
  },
  (table) => [
    // Why two people never get one seat.
    uniqueIndex("SeatAllocation_seat")
      .on(table.musicEventId, table.seatId)
      .where(sql`${table.dateReleased} is null`),
    uniqueIndex("SeatAllocation_place")
      .on(table.reservationItemId, table.position)
      .where(sql`${table.dateReleased} is null`),
    index("SeatAllocation_reservationItemId").on(table.reservationItemId),
    check("SeatAllocation_position", sql`${table.position} between 1 and 10`),
  ],
);

/** Lets one person in. It exists only after the payment. */
export const ticket = pgTable(
  "Ticket",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    reservationItemId: uuid("reservationItemId")
      .notNull()
      .references(() => reservationItem.id),
    /** The first, second and so on of its type in this order. */
    position: integer("position").notNull(),
    ticketStatus: text("ticketStatus", {
      enum: ["valid", "cancelled", "shared"],
    })
      .notNull()
      .default("valid"),
    dateCancelled: moment("dateCancelled"),
  },
  (table) => [
    unique("Ticket_reservationItemId_position").on(
      table.reservationItemId,
      table.position,
    ),
    check(
      "Ticket_dateCancelled",
      sql`(${table.ticketStatus} = 'cancelled') = (${table.dateCancelled} is not null)`,
    ),
    check("Ticket_position", sql`${table.position} between 1 and 10`),
    check(
      "Ticket_ticketStatus",
      sql`${table.ticketStatus} in ('valid', 'cancelled', 'shared')`,
    ),
  ],
);
