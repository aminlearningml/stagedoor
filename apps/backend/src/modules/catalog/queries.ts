import { and, asc, eq, gt, inArray, lte, ne, or, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { MusicEvent } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { organizationNames } from "../identity/index.ts";
import { placesLeft } from "../inventory/index.ts";
import { musicEventAvailability, offerAvailability } from "./availability.ts";
import type { Position } from "./cursor.ts";
import {
  musicEvent,
  musicEventPerformer,
  musicGroup,
  offer,
  place,
} from "./tables.ts";

/** The database's clock decides what is upcoming and what is on sale. */
export async function databaseNow(db: Db): Promise<Date> {
  const result = await db.execute<{ now: number }>(
    sql`select (extract(epoch from now()) * 1000)::float8 as now`,
  );
  return new Date(Number(result.rows[0]?.now));
}

const isPublished = (now: Date) => lte(musicEvent.datePublished, now);

/** Upcoming concerts, soonest first. */
export function findUpcoming(
  db: Db,
  now: Date,
  options: { words: string[]; after?: Position | undefined; limit: number },
) {
  const { after } = options;
  return db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(
      and(
        isPublished(now),
        // A postponed concert hasn't started, whatever its old date says.
        or(
          gt(musicEvent.startDate, now),
          eq(musicEvent.eventStatus, "postponed"),
        ),
        after &&
          or(
            gt(musicEvent.startDate, after.startDate),
            and(
              eq(musicEvent.startDate, after.startDate),
              gt(musicEvent.id, after.id),
            ),
          ),
        ...options.words.map(hasWord),
      ),
    )
    .orderBy(asc(musicEvent.startDate), asc(musicEvent.id))
    .limit(options.limit);
}

export function findPublished(db: Db, now: Date, id: string) {
  return db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(and(isPublished(now), eq(musicEvent.id, id)));
}

// strpos and not "like", so that % and _ are ordinary characters.
function hasWord(word: string) {
  const inText = (column: unknown) =>
    sql`strpos(unaccent(lower(${column})), unaccent(lower(${word}))) > 0`;
  return sql`(${inText(musicEvent.name)} or ${inText(place.name)} or ${inText(place.addressLocality)} or exists (
    select 1 from ${musicEventPerformer}
    join ${musicGroup} on ${musicGroup.id} = ${musicEventPerformer.musicGroupId}
    where ${musicEventPerformer.musicEventId} = ${musicEvent.id} and ${inText(musicGroup.name)}
  ))`;
}

/**
 * Adds everything the API shows, with one question per table for all concerts together,
 * however many there are.
 */
export async function complete(
  db: Db,
  now: Date,
  rows: Awaited<ReturnType<typeof findUpcoming>>,
): Promise<MusicEvent[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.musicEvent.id);
  const [performers, offers, organizers] = await Promise.all([
    db
      .select({
        musicEventId: musicEventPerformer.musicEventId,
        id: musicGroup.id,
        name: musicGroup.name,
      })
      .from(musicEventPerformer)
      .innerJoin(
        musicGroup,
        eq(musicEventPerformer.musicGroupId, musicGroup.id),
      )
      .where(inArray(musicEventPerformer.musicEventId, ids))
      .orderBy(asc(musicEventPerformer.position)),
    db
      .select()
      .from(offer)
      .where(
        and(
          inArray(offer.musicEventId, ids),
          ne(offer.offerStatus, "withdrawn"),
        ),
      )
      .orderBy(asc(offer.priceInCents), asc(offer.name), asc(offer.id)),
    organizationNames(
      db,
      rows.map((row) => row.musicEvent.organizerId),
    ),
  ]);
  const left = await placesLeft(
    db,
    offers.map((row) => row.id),
  );

  return rows.map(({ musicEvent: event, place: location }) => {
    const shown = offers
      .filter((row) => row.musicEventId === event.id)
      .map((row) => ({
        ...row,
        price: price(row.priceInCents),
        availability: offerAvailability(
          { ...row, left: left.of(row.id) },
          event,
          now,
        ),
      }));
    const open = shown.filter((row) => row.availability !== "saleEnded");
    // Sorted by price, so the first is the lowest.
    const lowest = open[0];
    return {
      id: event.id,
      name: event.name,
      eventStatus: event.eventStatus,
      doorTime: event.doorTime,
      startDate: event.startDate,
      hasStarted: event.eventStatus !== "postponed" && event.startDate <= now,
      endDate: event.endDate,
      location,
      organizer: organizer(event.organizerId, organizers),
      performer: performers.filter((row) => row.musicEventId === event.id),
      offers: shown,
      availability: musicEventAvailability(
        open.length,
        left.together(open.map((row) => row.id)),
      ),
      lowPriceInCents: lowest?.priceInCents ?? null,
      lowPrice: lowest ? price(lowest.priceInCents) : null,
      priceCurrency: lowest?.priceCurrency ?? null,
    };
  });
}

// No foreign key crosses a module, so a wrong ID shows here and not as an empty name.
function organizer(id: string, names: Map<string, string>) {
  const name = names.get(id);
  if (name === undefined)
    throw new Error(`${writeId("Organization", id)} is missing`);
  return { id, name };
}

const price = (cents: number): string => (cents / 100).toFixed(2);
