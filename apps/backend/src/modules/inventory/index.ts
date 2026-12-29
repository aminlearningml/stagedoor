import { eq, inArray } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { stock, stockPool } from "./tables.ts";

export {
  confirmHold,
  findTicketPlaces,
  holdTransfer,
  moveTicket,
  countInvitationTickets,
  findInvitationSeats,
  findLateInvitationHolds,
  releaseInvitationHold,
  takeInvitationHold,
  findHoldEnds,
  findLateHolds,
  findSeatAllocations,
  findTakenSeats,
  findTickets,
  holdTickets,
  releaseHold,
  returnTickets,
  stopSales,
} from "./holds.ts";

export { countTickets, type TicketCount } from "./counts.ts";

export interface PlacesLeft {
  /** The lower of the offer's own counter and that of the shared places. */
  of(offerId: string): number;
  /** For several offers together, so shared places are not counted twice. */
  together(offerIds: string[]): number;
}

export async function placesLeft(
  db: Db,
  offerIds: string[],
): Promise<PlacesLeft> {
  const rows = await db
    .select({
      offerId: stock.offerId,
      stockPoolId: stock.stockPoolId,
      own: stock.available,
      shared: stockPool.available,
    })
    .from(stock)
    .innerJoin(stockPool, eq(stock.stockPoolId, stockPool.id))
    .where(inArray(stock.offerId, offerIds));
  const byOffer = new Map(rows.map((row) => [row.offerId, row]));
  return {
    of(offerId) {
      const row = byOffer.get(offerId);
      return row ? Math.min(row.own, row.shared) : 0;
    },
    together(ids) {
      const pools = new Map<string, { own: number; shared: number }>();
      for (const id of ids) {
        const row = byOffer.get(id);
        if (!row) continue;
        const own = (pools.get(row.stockPoolId)?.own ?? 0) + row.own;
        pools.set(row.stockPoolId, { own, shared: row.shared });
      }
      let total = 0;
      for (const pool of pools.values())
        total += Math.min(pool.own, pool.shared);
      return total;
    },
  };
}

export async function addStockPools(
  db: Db,
  rows: (typeof stockPool.$inferInsert)[],
): Promise<string[]> {
  const added = await db
    .insert(stockPool)
    .values(rows)
    .returning({ id: stockPool.id });
  return added.map((row) => row.id);
}

export async function addStock(
  db: Db,
  rows: (typeof stock.$inferInsert)[],
): Promise<void> {
  await db.insert(stock).values(rows);
}

/**
 * Gives a draft its places, and removes the ones it had. Ticket types with the same pool share
 * its places. Only for a draft: nobody can hold tickets of one, so no reservation refers to its
 * counters.
 */
export async function replacePlaces(
  db: Db,
  musicEventId: string,
  pools: { seatMapAreaId: string | null; name: string; capacity: number }[],
  offers: {
    offerId: string;
    seatMapAreaId: string | null;
    capacity: number;
  }[],
): Promise<void> {
  await removePlaces(db, musicEventId);
  if (pools.length === 0) return;
  const ids = await addStockPools(
    db,
    pools.map((pool) => ({
      ...pool,
      musicEventId,
      available: pool.capacity,
    })),
  );
  if (offers.length === 0) return;
  await addStock(
    db,
    offers.map(({ offerId, seatMapAreaId, capacity }) => ({
      offerId,
      capacity,
      musicEventId,
      stockPoolId:
        ids[pools.findIndex((one) => one.seatMapAreaId === seatMapAreaId)]!,
      available: capacity,
    })),
  );
}

/** Only for a draft, like replacePlaces. */
export async function removePlaces(
  db: Db,
  musicEventId: string,
): Promise<void> {
  await db.delete(stock).where(eq(stock.musicEventId, musicEventId));
  await db.delete(stockPool).where(eq(stockPool.musicEventId, musicEventId));
}
