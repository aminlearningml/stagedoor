import { sql } from "drizzle-orm";
import {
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

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

const moment = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 });

/** One purchase, for one concert. */
export const order = pgTable(
  "Order",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    customerId: uuid("customerId").notNull(),
    organizerId: uuid("organizerId").notNull(),
    musicEventId: uuid("musicEventId").notNull(),
    idempotencyKey: text("idempotencyKey").notNull(),
    /** Tells a retry from another order with the same key (ADR-004). */
    requestHash: text("requestHash").notNull(),
    orderStatus: text("orderStatus", {
      enum: ["paymentDue", "paid", "expired", "cancelled"],
    })
      .notNull()
      .default("paymentDue"),
    ticketCount: integer("ticketCount").notNull(),
    totalInCents: integer("totalInCents").notNull(),
    priceCurrency: text("priceCurrency").notNull(),
    /** When it expired or was cancelled. */
    dateClosed: moment("dateClosed"),
  },
  (table) => [
    unique("Order_customerId_idempotencyKey").on(
      table.customerId,
      table.idempotencyKey,
    ),
    // One unpaid order per guest per concert (RFC-002).
    uniqueIndex("Order_unpaid")
      .on(table.customerId, table.musicEventId)
      .where(sql`${table.orderStatus} = 'paymentDue'`),
    check(
      "Order_orderStatus",
      sql`${table.orderStatus} in ('paymentDue', 'paid', 'expired', 'cancelled')`,
    ),
    check("Order_ticketCount", sql`${table.ticketCount} between 1 and 10`),
    check("Order_totalInCents", sql`${table.totalInCents} >= 0`),
    check(
      "Order_dateClosed",
      sql`(${table.orderStatus} in ('expired', 'cancelled')) = (${table.dateClosed} is not null)`,
    ),
  ],
);

/** A ticket type in an order, with its name and price at that moment. */
export const orderItem = pgTable(
  "OrderItem",
  {
    id: id(),
    orderId: uuid("orderId")
      .notNull()
      .references(() => order.id),
    offerId: uuid("offerId").notNull(),
    name: text("name").notNull(),
    orderQuantity: integer("orderQuantity").notNull(),
    priceInCents: integer("priceInCents").notNull(),
  },
  (table) => [
    index("OrderItem_orderId").on(table.orderId),
    check(
      "OrderItem_orderQuantity",
      sql`${table.orderQuantity} between 1 and 10`,
    ),
    check("OrderItem_priceInCents", sql`${table.priceInCents} >= 0`),
  ],
);
