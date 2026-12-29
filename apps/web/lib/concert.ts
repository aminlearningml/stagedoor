import { graphql } from "../generated/index.ts";
import type { ConcertQuery } from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { keepFor } from "./keep.ts";

const query = graphql(`
  query Concert($id: ID!) {
    musicEvent(id: $id) {
      id
      name
      eventStatus
      hasStarted
      doorTime
      startDate
      endDate
      location {
        name
        streetAddress
        addressLocality
        timeZone
      }
      organizer {
        name
      }
      performer {
        id
        name
      }
      offers {
        id
        name
        priceInCents
        priceCurrency
        feeInCents
        validFrom
        availability
        seatMapArea {
          id
          kind
        }
      }
      lastChange {
        kind
        previousStartDate
        previousLocation {
          name
        }
      }
    }
  }
`);

export type Concert = NonNullable<ConcertQuery["musicEvent"]>;

const isId = /^con_[0-9a-f]{32}$/;

const ask = keepFor(10_000, async (id: string) => {
  const data = await askBackend(query, { id });
  return data.musicEvent ?? null;
});

/** Null when there is no such concert. Throws when the backend doesn't answer. */
export async function findConcert(id: string): Promise<Concert | null> {
  // An address that can't be a concert never reaches the backend or the memory.
  return isId.test(id) ? ask(id) : null;
}
