import { graphql } from "../generated/index.ts";
import type { ConcertsQuery } from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { keepFor } from "./keep.ts";

const query = graphql(`
  query Concerts($search: String, $after: String) {
    musicEvents(search: $search, after: $after) {
      musicEvents {
        id
        name
        eventStatus
        startDate
        availability
        lowPriceInCents
        priceCurrency
        location {
          name
          addressLocality
          timeZone
        }
      }
      nextCursor
    }
  }
`);

export type ConcertPage = ConcertsQuery["musicEvents"];

/** The longest search that the backend accepts. */
export const longestSearch = 100;

const ask = async (variables: { search?: string; after?: string }) =>
  (await askBackend(query, variables)).musicEvents;

// Only the first page is kept: there is no end to the number of searches and later pages.
const firstPage = keepFor(10_000, () => ask({}));

/** Throws when the backend doesn't answer, or refuses the question. */
export function findConcerts(
  search: string,
  after: string | undefined,
): Promise<ConcertPage> {
  if (!search && !after) return firstPage("");
  return ask({ ...(search && { search }), ...(after && { after }) });
}

/** The address of a page of the list. */
export function listAddress(search: string, after?: string): string {
  const parameters = new URLSearchParams({
    ...(search && { search }),
    ...(after && { after }),
  }).toString();
  return parameters ? `/?${parameters}` : "/";
}
