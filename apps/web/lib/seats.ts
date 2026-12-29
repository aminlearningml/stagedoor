import { graphql } from "../generated/index.ts";
import type { SeatsQuery } from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { keepFor } from "./keep.ts";

const all = graphql(`
  query Seats($seatMapAreaId: ID!) {
    seats(seatMapAreaId: $seatMapAreaId) {
      id
      rowName
      seatNumber
      x
      y
      isAccessible
    }
  }
`);

const taken = graphql(`
  query TakenSeats($musicEventId: ID!, $seatMapAreaId: ID!) {
    takenSeatIds(musicEventId: $musicEventId, seatMapAreaId: $seatMapAreaId)
  }
`);

const withCode = graphql(`
  query DiscountedOffers($musicEventId: ID!, $code: String!) {
    discountedOffers(musicEventId: $musicEventId, code: $code) {
      offerId
      priceInCents
    }
  }
`);

export type Seat = NonNullable<SeatsQuery["seats"]>[number];

// A seat map never changes, and a hall has few areas.
const seatsOf = keepFor(
  60 * 60_000,
  async (seatMapAreaId: string) =>
    (await askBackend(all, { seatMapAreaId })).seats ?? [],
  { most: 50 },
);

/** The seats of one area, and the ones that nobody can choose now, which are never kept. */
export async function findSeats(
  musicEventId: string,
  seatMapAreaId: string,
): Promise<{ seats: Seat[]; takenIds: string[] }> {
  const [seats, now] = await Promise.all([
    seatsOf(seatMapAreaId),
    askBackend(taken, { musicEventId, seatMapAreaId }),
  ]);
  return { seats, takenIds: now.takenSeatIds ?? [] };
}

/** What each ticket type costs with a code. Null when the code doesn't work now. */
export const findDiscount = async (musicEventId: string, code: string) =>
  (await askBackend(withCode, { musicEventId, code })).discountedOffers ?? null;
