import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import {
  reservation,
  reservationItem,
  stock,
  stockPool,
  ticket,
} from "./tables.ts";

export interface TicketCount {
  capacity: number;
  sold: number;
  held: number;
  left: number;
}

/** The numbers of RFC-004, section 7, for these concerts and their ticket types. */
export async function countTickets(db: Db, musicEventIds: string[]) {
  const held = db
    .select({
      quantity: sql`coalesce(sum(${reservationItem.quantity}), 0)::int`,
    })
    .from(reservationItem)
    .innerJoin(reservation, eq(reservation.id, reservationItem.reservationId))
    .where(
      and(
        eq(reservationItem.stockId, stock.id),
        eq(reservation.reservationStatus, "hold"),
        // A friend who pays takes a ticket that is sold already.
        eq(reservation.isTransfer, false),
      ),
    );
  /** What discount codes took off the tickets that are valid. */
  const discounted = db
    .select({
      cents: sql`coalesce(sum(${reservationItem.discountInCents}), 0)::int`,
    })
    .from(ticket)
    .innerJoin(
      reservationItem,
      eq(reservationItem.id, ticket.reservationItemId),
    )
    .where(
      and(
        eq(reservationItem.stockId, stock.id),
        eq(ticket.ticketStatus, "valid"),
      ),
    );
  // One query for the counters and the holds, so the numbers belong to the same moment.
  const rows = await db
    .select({
      musicEventId: stockPool.musicEventId,
      pool: {
        id: stockPool.id,
        capacity: stockPool.capacity,
        available: stockPool.available,
      },
      // Null for places without a ticket type, as a draft can have.
      stock: {
        offerId: stock.offerId,
        capacity: stock.capacity,
        available: stock.available,
      },
      held: sql<number>`(${held})`,
      discounted: sql<number>`(${discounted})`,
    })
    .from(stockPool)
    .leftJoin(stock, eq(stock.stockPoolId, stockPool.id))
    .where(inArray(stockPool.musicEventId, musicEventIds));

  return {
    /** Of one ticket type. */
    discountOf: (offerId: string): number =>
      rows.find((one) => one.stock?.offerId === offerId)?.discounted ?? 0,
    ofOffer(offerId: string): TicketCount | undefined {
      const row = rows.find((one) => one.stock?.offerId === offerId);
      if (!row?.stock) return undefined;
      const { capacity, available } = row.stock;
      return {
        capacity,
        sold: capacity - available - row.held,
        held: row.held,
        left: Math.min(available, row.pool.available),
      };
    },
    ofMusicEvent(musicEventId: string): TicketCount {
      const own = rows.filter((row) => row.musicEventId === musicEventId);
      const pools = [...new Map(own.map((row) => [row.pool.id, row.pool]))].map(
        ([, pool]) => pool,
      );
      const capacity = sum(pools.map((pool) => pool.capacity));
      const left = sum(pools.map((pool) => pool.available));
      const together = sum(own.map((row) => row.held));
      return {
        capacity,
        sold: capacity - left - together,
        held: together,
        left,
      };
    },
  };
}

const sum = (numbers: number[]): number =>
  numbers.reduce((total, one) => total + one, 0);
