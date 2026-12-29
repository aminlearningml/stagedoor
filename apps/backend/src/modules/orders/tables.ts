import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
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
    /** The account that it is also in. Empty when an account placed it itself. */
    accountId: uuid("accountId"),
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
    index("Order_accountId").on(table.accountId),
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

/** One attempt to pay for an order, in its currency. Its ID is the key at the provider (ADR-004). */
export const payment = pgTable(
  "Payment",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    orderId: uuid("orderId")
      .notNull()
      .references(() => order.id),
    amountInCents: integer("amountInCents").notNull(),
    /** Open means that we don't know yet, not that it failed. */
    paymentStatus: text("paymentStatus", {
      enum: ["open", "complete", "declined", "cancelled"],
    })
      .notNull()
      .default("open"),
    dateEnded: moment("dateEnded"),
  },
  (table) => [
    index("Payment_orderId").on(table.orderId),
    // Nobody pays twice for one order.
    uniqueIndex("Payment_openOrComplete")
      .on(table.orderId)
      .where(sql`${table.paymentStatus} in ('open', 'complete')`),
    // Only for the job that looks for open payments.
    index("Payment_open")
      .on(table.dateCreated)
      .where(sql`${table.paymentStatus} = 'open'`),
    // So that a refund can point at the amount too.
    unique("Payment_id_amountInCents").on(table.id, table.amountInCents),
    check(
      "Payment_paymentStatus",
      sql`${table.paymentStatus} in ('open', 'complete', 'declined', 'cancelled')`,
    ),
    check("Payment_amountInCents", sql`${table.amountInCents} > 0`),
    check(
      "Payment_dateEnded",
      sql`(${table.paymentStatus} = 'open') = (${table.dateEnded} is null)`,
    ),
  ],
);

/** Money that goes back. Always the full amount of a payment, and once. */
export const refund = pgTable(
  "Refund",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    paymentId: uuid("paymentId").notNull().unique("Refund_paymentId"),
    amountInCents: integer("amountInCents").notNull(),
    refundStatus: text("refundStatus", { enum: ["open", "complete", "failed"] })
      .notNull()
      .default("open"),
    /** Part of the key at the provider, which keeps its answer to an old key. */
    attemptNumber: integer("attemptNumber").notNull().default(1),
    dateCompleted: moment("dateCompleted"),
  },
  (table) => [
    // Never more, or less, than was paid.
    foreignKey({
      name: "Refund_payment",
      columns: [table.paymentId, table.amountInCents],
      foreignColumns: [payment.id, payment.amountInCents],
    }),
    index("Refund_unfinished")
      .on(table.id)
      .where(sql`${table.refundStatus} <> 'complete'`),
    check(
      "Refund_refundStatus",
      sql`${table.refundStatus} in ('open', 'complete', 'failed')`,
    ),
    check(
      "Refund_dateCompleted",
      sql`(${table.refundStatus} = 'complete') = (${table.dateCompleted} is not null)`,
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
