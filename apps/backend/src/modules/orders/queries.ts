import { and, asc, desc, eq, inArray, lt, or, type SQL } from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { Order } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { findMusicEvents, findSeats, price } from "../catalog/index.ts";
import {
  findHoldEnds,
  findSeatAllocations,
  findTickets,
} from "../inventory/index.ts";
import { findConfirmations } from "../notifications/index.ts";
import { order, orderItem, payment, refund } from "./tables.ts";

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
  const { rows, items, holdEnds, tickets, places, payments, confirmations } =
    await db.transaction(
      async (transaction) => {
        const found = await transaction
          .select()
          .from(order)
          .where(where)
          .orderBy(desc(order.id))
          .limit(limit);
        const ids = found.map((row) => row.id);
        return {
          rows: found,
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
            .leftJoin(refund, eq(refund.paymentId, payment.id))
            .where(inArray(payment.orderId, ids))
            .orderBy(desc(payment.id)),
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
  return rows.map((row) => {
    const musicEvent = musicEvents.find((one) => one.id === row.musicEventId);
    const hold = holdEnds.get(row.id);
    // No foreign key crosses a module, so a wrong ID shows here.
    if (!musicEvent || !hold)
      throw new Error(
        `${writeId("Order", row.id)} misses its concert or its hold`,
      );
    const last = payments.find((one) => one.Payment.orderId === row.id);
    return {
      id: row.id,
      dateCreated: row.dateCreated,
      orderStatus: row.orderStatus,
      musicEvent,
      orderedItem: items
        .filter((item) => item.orderId === row.id)
        .map((item) => ({
          seats: seatsOf(item.id).map((one) => one.seat),
          name: item.name,
          orderQuantity: item.orderQuantity,
          priceInCents: item.priceInCents,
          price: price(item.priceInCents),
          priceCurrency: row.priceCurrency,
          tickets: tickets
            .filter((one) => one.orderItemId === item.id)
            .map((ticket) => ({
              ...ticket,
              seat:
                seatsOf(item.id).find((one) => one.position === ticket.position)
                  ?.seat ?? null,
            })),
        })),
      ticketCount: row.ticketCount,
      totalInCents: row.totalInCents,
      total: price(row.totalInCents),
      priceCurrency: row.priceCurrency,
      expires: hold.expires,
      isLate: hold.isLate,
      payment: last
        ? {
            id: last.Payment.id,
            paymentStatus: last.Payment.paymentStatus,
            refund: last.Refund && {
              id: last.Refund.id,
              refundStatus: last.Refund.refundStatus,
              amountInCents: last.Refund.amountInCents,
              amount: price(last.Refund.amountInCents),
              priceCurrency: row.priceCurrency,
            },
          }
        : null,
      confirmation: confirmations.get(row.id) ?? null,
    };
  });
}
