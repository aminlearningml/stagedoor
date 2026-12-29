import { sql } from "drizzle-orm";
import {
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

/** Lowers the price for who types it, for one concert (RFC-007). */
export const discountCode = pgTable(
  "DiscountCode",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    musicEventId: uuid("musicEventId").notNull(),
    /** In capitals. */
    code: text("code").notNull(),
    kind: text("kind", { enum: ["percentage", "amount"] }).notNull(),
    value: integer("value").notNull(),
    validFrom: moment("validFrom").notNull(),
    validThrough: moment("validThrough"),
    /** One use is one order. */
    maximumUses: integer("maximumUses").notNull(),
    uses: integer("uses").notNull().default(0),
    discountStatus: text("discountStatus", { enum: ["active", "paused"] })
      .notNull()
      .default("active"),
  },
  (table) => [
    unique("DiscountCode_musicEventId_code").on(table.musicEventId, table.code),
    check("DiscountCode_code", sql`${table.code} = upper(${table.code})`),
    check("DiscountCode_kind", sql`${table.kind} in ('percentage', 'amount')`),
    check(
      "DiscountCode_value",
      sql`${table.value} > 0 and (${table.kind} <> 'percentage' or ${table.value} <= 90)`,
    ),
    check(
      "DiscountCode_uses",
      sql`${table.uses} between 0 and ${table.maximumUses}`,
    ),
    check(
      "DiscountCode_discountStatus",
      sql`${table.discountStatus} in ('active', 'paused')`,
    ),
  ],
);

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
    discountCodeId: uuid("discountCodeId").references(() => discountCode.id),
    /** When it expired or was cancelled. */
    dateClosed: moment("dateClosed"),
    /** The version of the concert that the customer bought (RFC-006, section 8). */
    musicEventVersion: integer("musicEventVersion").notNull().default(1),
    /** The version that we last told them about. */
    toldMusicEventVersion: integer("toldMusicEventVersion")
      .notNull()
      .default(1),
  },
  (table) => [
    unique("Order_customerId_idempotencyKey").on(
      table.customerId,
      table.idempotencyKey,
    ),
    index("Order_accountId").on(table.accountId),
    index("Order_musicEventId").on(table.musicEventId),
    check(
      "Order_toldMusicEventVersion",
      sql`${table.toldMusicEventVersion} >= ${table.musicEventVersion}`,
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
    /** What went back, or is on its way. Never more than was paid. */
    refundedInCents: integer("refundedInCents").notNull().default(0),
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
    check(
      "Payment_refundedInCents",
      sql`${table.refundedInCents} between 0 and ${table.amountInCents}`,
    ),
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

/** Money that goes back: all of a payment, or a part of it (RFC-006, section 9). */
export const refund = pgTable(
  "Refund",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    paymentId: uuid("paymentId")
      .notNull()
      .references(() => payment.id),
    amountInCents: integer("amountInCents").notNull(),
    /** The part of the amount that is our fee. */
    feeInCents: integer("feeInCents").notNull().default(0),
    reason: text("reason", {
      enum: [
        "latePayment",
        "eventCancelled",
        "eventMoved",
        "requested",
        "ticketShared",
      ],
    }).notNull(),
    refundStatus: text("refundStatus", { enum: ["open", "complete", "failed"] })
      .notNull()
      .default("open"),
    /** Part of the key at the provider, which keeps its answer to an old key. */
    attemptNumber: integer("attemptNumber").notNull().default(1),
    dateCompleted: moment("dateCompleted"),
  },
  (table) => [
    index("Refund_paymentId").on(table.paymentId),
    index("Refund_unfinished")
      .on(table.id)
      .where(sql`${table.refundStatus} <> 'complete'`),
    check("Refund_amountInCents", sql`${table.amountInCents} > 0`),
    check(
      "Refund_feeInCents",
      sql`${table.feeInCents} between 0 and ${table.amountInCents}`,
    ),
    check(
      "Refund_reason",
      sql`${table.reason} in ('latePayment', 'eventCancelled', 'eventMoved', 'requested', 'ticketShared')`,
    ),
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

/** A ticket that a refund is for. A ticket goes back once. */
export const refundItem = pgTable(
  "RefundItem",
  {
    id: id(),
    refundId: uuid("refundId")
      .notNull()
      .references(() => refund.id),
    ticketId: uuid("ticketId").notNull().unique("RefundItem_ticketId"),
    /** What goes back for this ticket, and the part of it that is our fee. */
    priceInCents: integer("priceInCents").notNull(),
    feeInCents: integer("feeInCents").notNull().default(0),
  },
  (table) => [
    index("RefundItem_refundId").on(table.refundId),
    check("RefundItem_priceInCents", sql`${table.priceInCents} >= 0`),
    check(
      "RefundItem_feeInCents",
      sql`${table.feeInCents} between 0 and ${table.priceInCents}`,
    ),
  ],
);

/** A customer asks for money back. The organiser says yes first, and then Stagedoor. */
export const refundRequest = pgTable(
  "RefundRequest",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    orderId: uuid("orderId")
      .notNull()
      .references(() => order.id),
    requestedByUserId: uuid("requestedByUserId").notNull(),
    reason: text("reason", {
      enum: ["ill", "cannotAttend", "other"],
    }).notNull(),
    requestStatus: text("requestStatus", {
      enum: ["open", "inReview", "approved", "declined", "withdrawn"],
    })
      .notNull()
      .default("open"),
    /** The organiser's yes. */
    acceptedByUserId: uuid("acceptedByUserId"),
    dateAccepted: moment("dateAccepted"),
    /**
     * Who ended it. Null when nobody had to: after a move or a cancellation, and for a request
     * that a new one replaced.
     */
    decidedByUserId: uuid("decidedByUserId"),
    dateDecided: moment("dateDecided"),
    declineReason: text("declineReason"),
  },
  (table) => [
    index("RefundRequest_orderId").on(table.orderId),
    // Only what waits for someone, the oldest first.
    index("RefundRequest_waiting")
      .on(table.requestStatus, table.id)
      .where(sql`${table.requestStatus} in ('open', 'inReview')`),
    uniqueIndex("RefundRequest_onePerOrder")
      .on(table.orderId)
      .where(sql`${table.requestStatus} in ('open', 'inReview')`),
    check(
      "RefundRequest_reason",
      sql`${table.reason} in ('ill', 'cannotAttend', 'other')`,
    ),
    check(
      "RefundRequest_requestStatus",
      sql`${table.requestStatus} in ('open', 'inReview', 'approved', 'declined', 'withdrawn')`,
    ),
    check(
      "RefundRequest_dateAccepted",
      sql`${table.requestStatus} <> 'inReview' or ${table.dateAccepted} is not null`,
    ),
    check(
      "RefundRequest_dateDecided",
      sql`(${table.requestStatus} in ('open', 'inReview')) = (${table.dateDecided} is null)`,
    ),
    check(
      "RefundRequest_declineReason",
      sql`(${table.requestStatus} = 'declined') = (${table.declineReason} is not null)`,
    ),
  ],
);

export const refundRequestItem = pgTable(
  "RefundRequestItem",
  {
    refundRequestId: uuid("refundRequestId")
      .notNull()
      .references(() => refundRequest.id),
    ticketId: uuid("ticketId").notNull(),
  },
  (table) => [primaryKey({ columns: [table.refundRequestId, table.ticketId] })],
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
    /** Per ticket, the price of the organiser. The customer pays it less the discount, plus the fee. */
    priceInCents: integer("priceInCents").notNull(),
    discountInCents: integer("discountInCents").notNull().default(0),
    feeInCents: integer("feeInCents").notNull().default(0),
  },
  (table) => [
    index("OrderItem_orderId").on(table.orderId),
    check(
      "OrderItem_orderQuantity",
      sql`${table.orderQuantity} between 1 and 10`,
    ),
    check("OrderItem_priceInCents", sql`${table.priceInCents} >= 0`),
    check(
      "OrderItem_discountInCents",
      sql`${table.discountInCents} between 0 and ${table.priceInCents}`,
    ),
    check(
      "OrderItem_feeInCents",
      sql`${table.feeInCents} >= 0 and (${table.feeInCents} = 0 or ${table.priceInCents} > ${table.discountInCents})`,
    ),
  ],
);

/** Tickets that an organiser or a customer shares with one person (RFC-007, section 11). */
export const ticketInvitation = pgTable(
  "TicketInvitation",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    sharedBy: text("sharedBy", { enum: ["organizer", "customer"] }).notNull(),
    kind: text("kind", { enum: ["paid", "gift"] }).notNull(),
    musicEventId: uuid("musicEventId").notNull(),
    offerId: uuid("offerId").notNull(),
    /** Only of a customer: the ticket that they share. */
    ticketId: uuid("ticketId"),
    /** A note for who shares, such as "Noa". */
    label: text("label").notNull(),
    ticketCount: integer("ticketCount").notNull(),
    /** Never the code itself. */
    tokenHash: text("tokenHash").notNull().unique("TicketInvitation_tokenHash"),
    createdByUserId: uuid("createdByUserId").notNull(),
    /** Open and past its time also counts as expired, before the job says so. */
    invitationStatus: text("invitationStatus", {
      enum: ["open", "accepted", "withdrawn", "expired"],
    })
      .notNull()
      .default("open"),
    expires: moment("expires").notNull(),
    /** The order of who took it. */
    orderId: uuid("orderId").references(() => order.id),
  },
  (table) => [
    index("TicketInvitation_musicEventId").on(table.musicEventId),
    index("TicketInvitation_orderId").on(table.orderId),
    index("TicketInvitation_ticketId").on(table.ticketId),
    uniqueIndex("TicketInvitation_openTicket")
      .on(table.ticketId)
      .where(sql`${table.invitationStatus} = 'open'`),
    check(
      "TicketInvitation_sharedBy",
      sql`${table.sharedBy} in ('organizer', 'customer')`,
    ),
    check("TicketInvitation_kind", sql`${table.kind} in ('paid', 'gift')`),
    check(
      "TicketInvitation_invitationStatus",
      sql`${table.invitationStatus} in ('open', 'accepted', 'withdrawn', 'expired')`,
    ),
    check(
      "TicketInvitation_orderId",
      sql`(${table.invitationStatus} = 'accepted') = (${table.orderId} is not null)`,
    ),
    check(
      "TicketInvitation_ticketId",
      sql`(${table.sharedBy} = 'customer') = (${table.ticketId} is not null)`,
    ),
    check(
      "TicketInvitation_ticketCount",
      sql`${table.ticketCount} between 1 and 4`,
    ),
  ],
);

/** How many tickets of a concert its organiser shares themselves. */
export const sharedTicketLimit = pgTable(
  "SharedTicketLimit",
  {
    musicEventId: uuid("musicEventId").primaryKey(),
    ticketLimit: integer("ticketLimit").notNull(),
  },
  (table) => [
    check(
      "SharedTicketLimit_ticketLimit",
      sql`${table.ticketLimit} between 0 and 10`,
    ),
  ],
);
