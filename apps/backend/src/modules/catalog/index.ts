import type { Db } from "../../database.ts";
import {
  musicEvent,
  musicEventChange,
  musicEventPerformer,
  musicGroup,
  offer,
  place,
} from "./tables.ts";

export {
  databaseNow,
  findMusicEvents,
  findSale,
  hasStarted,
  price,
} from "./queries.ts";
export {
  findChangeToHandle,
  findConcertState,
  findDashboardConcert,
  findSettledConcerts,
  findUnhandledChanges,
  markHandled,
} from "./last-changes.ts";
export { findOrganizerConcerts } from "./organizer-queries.ts";
export { findOfferConcert, findOfferNames } from "./queries.ts";
export type { ChangeSoon } from "./event-changes.ts";
export { currencyOf } from "./currency.ts";
export { addSeatMap, findSeats } from "./seat-maps.ts";
export { catalogChanges, catalogQueries } from "./resolvers.ts";

// Adding rows: used by the demo data, and by tests.

export async function addPlaces(
  db: Db,
  rows: (typeof place.$inferInsert)[],
): Promise<string[]> {
  const added = await db.insert(place).values(rows).returning({ id: place.id });
  return added.map((row) => row.id);
}

export async function addMusicGroups(
  db: Db,
  rows: (typeof musicGroup.$inferInsert)[],
): Promise<string[]> {
  const added = await db
    .insert(musicGroup)
    .values(rows)
    .returning({ id: musicGroup.id });
  return added.map((row) => row.id);
}

export async function addMusicEvents(
  db: Db,
  rows: (typeof musicEvent.$inferInsert)[],
): Promise<string[]> {
  const added = await db
    .insert(musicEvent)
    .values(rows)
    .returning({ id: musicEvent.id });
  return added.map((row) => row.id);
}

export async function addPerformers(
  db: Db,
  rows: (typeof musicEventPerformer.$inferInsert)[],
): Promise<void> {
  await db.insert(musicEventPerformer).values(rows);
}

export async function addOffers(
  db: Db,
  rows: (typeof offer.$inferInsert)[],
): Promise<string[]> {
  const added = await db.insert(offer).values(rows).returning({ id: offer.id });
  return added.map((row) => row.id);
}

export async function addMusicEventChanges(
  db: Db,
  rows: (typeof musicEventChange.$inferInsert)[],
): Promise<void> {
  if (rows.length > 0) await db.insert(musicEventChange).values(rows);
}
