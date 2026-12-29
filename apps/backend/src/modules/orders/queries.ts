import { and, asc, desc, eq, inArray, lt, or, type SQL } from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { Order } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import {
  databaseNow,
  findMusicEvents,
  findSeats,
  price,
} from "../catalog/index.ts";
import {
  findHoldEnds,
  findSeatAllocations,
  findTicketPlaces,
  findTickets,
} from "../inventory/index.ts";
import { findConfirmations } from "../notifications/index.ts";
import { refundOption } from "./refund-rules.ts";
import {
  discountCode,
  order,
  orderItem,
  payment,
  refund,
  refundItem,
  refundRequest,
  refundRequestItem,
  ticketInvitation,
} from "./tables.ts";

export const hasId = (id: string) => eq(order.id, id);

export const isUnpaidFor = (musicEventId: string) =>
  and(
    eq(order.musicEventId, musicEventId),
    eq(order.orderStatus, "paymentDue"),
  );

// An ID starts with the time it was made (conventions, values), so it sorts by age.
export const isOlderThan = (id: string) => lt(order.id, id);

/** Placed by them, or also in their account (RFC-005). Every step that locks an order asks this. */
export const isOf = (userId: string) =>
  or(eq(order.customerId, userId), eq(order.accountId, userId));

/**
 * The orders of this customer, the newest first. Every reading of orders goes through here, so
 * nobody can see the order of someone else.
 */
export const findOrders = (
  db: Db,
  userId: string,
  options: { where?: SQL | undefined; limit: number },
): Promise<Order[]> =>
  findWhere(db, and(isOf(userId), options.where), options.limit);

/** For an organiser and Stagedoor, the newest first: check the permission first. */
export const findAnyOrders = (db: Db, ids: string[]) =>
  ids.length === 0
    ? Promise.resolve([])
    : findWhere(db, inArray(order.id, ids), ids.length);

/** Whoever it belongs to: only for support and admin, so check the permission first. */
export const findAnyOrder = async (db: Db, id: string) =>
  (await findWhere(db, hasId(id), 1))[0];

async function findWhere(
  db: Db,
  where: SQL | undefined,
  limit: number,
): Promise<Order[]> {
  // All of it at one moment. Otherwise an order that is being paid right now could come back
  // unpaid, but with its tickets.
  const {
    rows,
    items,
    holdEnds,
    tickets,
    places,
    payments,
    refunds,
    requests,
    confirmations,
    codes,
    gifts,
  } = await db.transaction(
    async (transaction) => {
      const found = await transaction
        .select()
        .from(order)
        .where(where)
        .orderBy(desc(order.id))
        .limit(limit);
      const ids = found.map((row) => row.id);
      // The gifts of customers among them, and the lines that were paid for.
      const links = await transaction
        .select({
          orderId: ticketInvitation.orderId,
          ticketId: ticketInvitation.ticketId,
        })
        .from(ticketInvitation)
        .where(
          and(
            inArray(ticketInvitation.orderId, ids),
            eq(ticketInvitation.sharedBy, "customer"),
            eq(ticketInvitation.kind, "gift"),
          ),
        );
      const sources = await findTicketPlaces(
        transaction,
        links.map((one) => one.ticketId!),
      );
      const paidLines = await transaction
        .select()
        .from(orderItem)
        .where(
          inArray(
            orderItem.id,
            sources.map((one) => one.orderItemId),
          ),
        );
      // A refund of a gift names the ticket that was paid for, on the payment of the giver.
      const giftRefunds = await transaction
        .select()
        .from(refundItem)
        .where(
          inArray(
            refundItem.ticketId,
            links.map((one) => one.ticketId!),
          ),
        );
      return {
        gifts: new Map(
          links.map((link) => {
            const source = sources.find(
              (one) => one.ticketId === link.ticketId,
            )!;
            const line = paidLines.find(
              (one) => one.id === source.orderItemId,
            )!;
            const went = giftRefunds.find(
              (one) => one.ticketId === link.ticketId,
            );
            return [link.orderId!, { line, went }];
          }),
        ),
        rows: found,
        codes: await transaction
          .select({ id: discountCode.id, code: discountCode.code })
          .from(discountCode)
          .where(
            inArray(
              discountCode.id,
              found.flatMap((row) => row.discountCodeId ?? []),
            ),
          ),
        items: await transaction
          .select()
          .from(orderItem)
          .where(inArray(orderItem.orderId, ids))
          .orderBy(asc(orderItem.id)),
        holdEnds: await findHoldEnds(transaction, ids),
        tickets: await findTickets(transaction, ids),
        places: await findSeatAllocations(transaction, ids),
        confirmations: await findConfirmations(transaction, ids),
        payments: await transaction
          .select()
          .from(payment)
          .where(inArray(payment.orderId, ids))
          .orderBy(desc(payment.id)),
        refunds: await transaction
          .select()
          .from(refund)
          .innerJoin(payment, eq(refund.paymentId, payment.id))
          .leftJoin(refundItem, eq(refundItem.refundId, refund.id))
          .where(inArray(payment.orderId, ids))
          .orderBy(desc(refund.id)),
        requests: await transaction
          .select()
          .from(refundRequest)
          .innerJoin(
            refundRequestItem,
            eq(refundRequestItem.refundRequestId, refundRequest.id),
          )
          .where(inArray(refundRequest.orderId, ids))
          .orderBy(desc(refundRequest.id)),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  if (rows.length === 0) return [];
  const musicEvents = await findMusicEvents(db, [
    ...new Set(rows.map((row) => row.musicEventId)),
  ]);
  const seats = await findSeats(
    db,
    places.map((place) => place.seatId),
  );
  /** The chosen seats of a line, each with its position. */
  const seatsOf = (orderItemId: string) =>
    places
      .filter((place) => place.orderItemId === orderItemId)
      .map((place) => {
        const seat = seats.find((one) => one.id === place.seatId);
        // No foreign key crosses a module, so a wrong ID shows here.
        if (!seat)
          throw new Error(`${writeId("Seat", place.seatId)} is missing`);
        return { position: place.position, seat };
      });
  const now = await databaseNow(db);
  /** A ticket as the API shows it, with its seat. */
  const show = (ticket: (typeof tickets)[number]) => ({
    ...ticket,
    // It depends on who asks, so ticketFields says it.
    isShareable: false,
    seat:
      seatsOf(ticket.orderItemId).find(
        (one) => one.position === ticket.position,
      )?.seat ?? null,
  });
  const shown = (ids: string[]) =>
    tickets.filter((one) => ids.includes(one.id)).map(show);
  return rows.map((row) => {
    const musicEvent = musicEvents.find((one) => one.id === row.musicEventId);
    const hold = holdEnds.get(row.id);
    // No foreign key crosses a module, so a wrong ID shows here.
    if (!musicEvent || !hold)
      throw new Error(
        `${writeId("Order", row.id)} misses its concert or its hold`,
      );
    const own = payments.filter((one) => one.orderId === row.id);
    const last = own[0];
    const lines = items.filter((item) => item.orderId === row.id);
    const gift = gifts.get(row.id);
    const option = refundOption(
      { ...row, isGiftOfCustomer: !!gift },
      {
        ...musicEvent,
        lastChange: musicEvent.lastChange as
          | (NonNullable<typeof musicEvent.lastChange> & { version: number })
          | null
          | undefined,
      },
      now,
    );
    // One row per ticket of a refund or request: back to one of each.
    const refundsOf = (paymentId: string) =>
      [
        ...new Map(
          refunds
            .filter((one) => one.Refund.paymentId === paymentId)
            .map((one) => [one.Refund.id, one.Refund]),
        ).values(),
      ].map((one) => ({
        id: one.id,
        reason: one.reason,
        refundStatus: one.refundStatus,
        amountInCents: one.amountInCents,
        amount: price(one.amountInCents),
        priceCurrency: row.priceCurrency,
        tickets: shown(
          refunds.flatMap((each) =>
            each.Refund.id === one.id && each.RefundItem
              ? [each.RefundItem.ticketId]
              : [],
          ),
        ),
      }));
    const ownRequests = [
      ...new Map(
        requests
          .filter((one) => one.RefundRequest.orderId === row.id)
          .map((one) => [one.RefundRequest.id, one.RefundRequest]),
      ).values(),
    ].map((request) => {
      const ids = requests
        .filter((one) => one.RefundRequest.id === request.id)
        .map((one) => one.RefundRequestItem.ticketId);
      // What went back, or what would go back now.
      const amountInCents = ids.reduce((sum, id) => {
        const went =
          gift?.went ??
          refunds.find((one) => one.RefundItem?.ticketId === id)?.RefundItem;
        if (request.requestStatus === "approved" && went)
          return sum + went.priceInCents;
        const ticket = tickets.find((one) => one.id === id);
        // For a gift of a customer: what goes back to them.
        const line =
          gift?.line ?? lines.find((item) => item.id === ticket?.orderItemId);
        if (!line) return sum;
        const fee = option === "atOnce" ? line.feeInCents : 0;
        return sum + line.priceInCents - line.discountInCents + fee;
      }, 0);
      return {
        id: request.id,
        dateCreated: request.dateCreated,
        reason: request.reason,
        requestStatus: request.requestStatus,
        tickets: shown(ids),
        amountInCents,
        amount: price(amountInCents),
        priceCurrency: row.priceCurrency,
        dateDecided: request.dateDecided,
        declineReason: request.declineReason,
      };
    });
    const refundedInCents = own.reduce(
      (sum, one) => sum + one.refundedInCents,
      0,
    );
    const lastRefunds = last ? refundsOf(last.id) : [];
    const change = musicEvent.lastChange as
      | (NonNullable<typeof musicEvent.lastChange> & { version: number })
      | null
      | undefined;
    return {
      id: row.id,
      dateCreated: row.dateCreated,
      orderStatus: row.orderStatus,
      musicEvent,
      lastChange:
        change && change.version > row.musicEventVersion ? change : null,
      refundOption: option,
      discountCode:
        codes.find((one) => one.id === row.discountCodeId)?.code ?? null,
      refundRequests: ownRequests,
      refundedInCents,
      refunded: price(refundedInCents),
      orderedItem: lines.map((item) => ({
        seats: seatsOf(item.id).map((one) => one.seat),
        name: item.name,
        orderQuantity: item.orderQuantity,
        originalPriceInCents: item.priceInCents,
        discountInCents: item.discountInCents,
        feeInCents: item.feeInCents,
        priceInCents:
          item.priceInCents - item.discountInCents + item.feeInCents,
        price: price(
          item.priceInCents - item.discountInCents + item.feeInCents,
        ),
        priceCurrency: row.priceCurrency,
        tickets: tickets.filter((one) => one.orderItemId === item.id).map(show),
      })),
      ticketCount: row.ticketCount,
      totalInCents: row.totalInCents,
      total: price(row.totalInCents),
      priceCurrency: row.priceCurrency,
      expires: hold.expires,
      isLate: hold.isLate,
      payment: last
        ? {
            id: last.id,
            paymentStatus: last.paymentStatus,
            refund: lastRefunds[0] ?? null,
            refunds: lastRefunds,
          }
        : null,
      confirmation: confirmations.get(row.id) ?? null,
    };
  });
}
