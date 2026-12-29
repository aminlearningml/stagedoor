// What changed about a concert after publishing, for those who read it (RFC-006, section 8).
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { MusicEventChange } from "../../generated/graphql.ts";
import { findSeatMaps } from "./seat-maps.ts";
import { currencyOf } from "./currency.ts";
import { musicEvent, musicEventChange, place } from "./tables.ts";

export type LastChange = MusicEventChange & {
  id: string;
  version: number;
  newStartDate: Date | null;
};

/** The newest change of each of these concerts that has one. */
export async function findLastChanges(
  db: Db,
  musicEventIds: string[],
): Promise<Map<string, LastChange>> {
  const rows = await db
    .select()
    .from(musicEventChange)
    .leftJoin(place, eq(musicEventChange.previousPlaceId, place.id))
    .where(inArray(musicEventChange.musicEventId, musicEventIds))
    .orderBy(asc(musicEventChange.version));
  const seatMaps = await findSeatMaps(
    db,
    rows.flatMap((row) => (row.Place ? [row.Place.id] : [])),
  );
  // A later row replaces an earlier one of the same concert.
  return new Map(
    rows.map(({ MusicEventChange: change, Place: previous }) => [
      change.musicEventId,
      {
        id: change.id,
        version: change.version,
        kind: change.kind,
        dateCreated: change.dateCreated,
        previousStartDate: change.previousStartDate,
        newStartDate: change.newStartDate,
        previousLocation: previous && {
          ...previous,
          seatMap: seatMaps.ofPlace(previous.id),
          get priceCurrency() {
            return currencyOf(previous.addressCountry);
          },
        },
        refundDeadlineDate: change.refundDeadlineDate,
      },
    ]),
  );
}

/** What decides about money back. Undefined when there is no such concert. */
export async function findConcertState(db: Db, id: string) {
  const [found] = await db
    .select({
      organizerId: musicEvent.organizerId,
      eventStatus: musicEvent.eventStatus,
      startDate: musicEvent.startDate,
    })
    .from(musicEvent)
    .where(eq(musicEvent.id, id));
  if (!found) return undefined;
  const lastChange = (await findLastChanges(db, [id])).get(id);
  return { ...found, lastChange };
}

/** A concert that its dashboard still shows, with what it needs of it. */
export async function findDashboardConcert(db: Db, id: string) {
  const [found] = await db
    .select({
      organizerId: musicEvent.organizerId,
      eventStatus: musicEvent.eventStatus,
      country: place.addressCountry,
    })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(
      and(
        eq(musicEvent.id, id),
        or(isNull(musicEvent.expires), gt(musicEvent.expires, sql`now()`)),
      ),
    );
  if (!found) return undefined;
  const { country, ...concert } = found;
  return { ...concert, priceCurrency: currencyOf(country) };
}

/** The changes that someone still has to hear, the oldest first. */
export const findUnhandledChanges = (db: Db) =>
  db
    .select({ id: musicEventChange.id })
    .from(musicEventChange)
    .where(isNull(musicEventChange.dateHandled))
    .orderBy(asc(musicEventChange.id));

/** A change that isn't handled, with the newest one of its concert: that is what we tell. */
export async function findChangeToHandle(db: Db, id: string) {
  const [found] = await db
    .select({ musicEventId: musicEventChange.musicEventId })
    .from(musicEventChange)
    .where(
      and(eq(musicEventChange.id, id), isNull(musicEventChange.dateHandled)),
    );
  if (!found) return undefined;
  const [newest] = await db
    .select()
    .from(musicEventChange)
    .where(eq(musicEventChange.musicEventId, found.musicEventId))
    .orderBy(desc(musicEventChange.version))
    .limit(1);
  return newest;
}

export async function markHandled(
  db: Db,
  musicEventId: string,
  version: number,
): Promise<void> {
  await db
    .update(musicEventChange)
    .set({ dateHandled: new Date() })
    .where(
      and(
        eq(musicEventChange.musicEventId, musicEventId),
        lte(musicEventChange.version, version),
        isNull(musicEventChange.dateHandled),
      ),
    );
}

/** A concert without an end is over this long after its start. */
const usualHours = 6;

/**
 * Which of these concerts an organiser can be paid for: cancelled with all its money back, or
 * over for so many days. A postponed concert has no date, so it isn't over.
 */
export async function findSettledConcerts(
  db: Db,
  ids: string[],
  days: number,
): Promise<string[]> {
  const rows = await db
    .select({ id: musicEvent.id })
    .from(musicEvent)
    .where(
      and(
        inArray(musicEvent.id, ids),
        or(
          and(
            eq(musicEvent.eventStatus, "cancelled"),
            // Until then some money may still have to go back.
            sql`not exists (select 1 from ${musicEventChange}
              where ${musicEventChange.musicEventId} = ${musicEvent.id}
                and ${musicEventChange.dateHandled} is null)`,
          ),
          and(
            sql`${musicEvent.eventStatus} not in ('cancelled', 'postponed')`,
            sql`coalesce(${musicEvent.endDate}, ${musicEvent.startDate} + make_interval(hours => ${usualHours}))
              < now() - make_interval(days => ${days})`,
          ),
        ),
      ),
    );
  return rows.map((row) => row.id);
}
