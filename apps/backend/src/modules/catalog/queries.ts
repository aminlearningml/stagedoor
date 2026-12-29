import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { MusicEvent, Place, SeatMap } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { findPricing } from "../billing/index.ts";
import { organizationNames, suspendedOrganizers } from "../identity/index.ts";
import { placesLeft } from "../inventory/index.ts";
import {
  isForSale,
  musicEventAvailability,
  offerAvailability,
} from "./availability.ts";
import { currencyOf } from "./currency.ts";
import type { Position } from "./cursor.ts";
import { findLastChanges } from "./last-changes.ts";
import { findSeatMaps } from "./seat-maps.ts";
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

/** A concert that a visitor made disappears by itself. Only its orders still find it (RFC-004). */
export const isNotGone = (now: Date) =>
  or(isNull(musicEvent.expires), gt(musicEvent.expires, now));

const isPublished = (now: Date, blocked: string[]) =>
  and(
    lte(musicEvent.datePublished, now),
    isNotGone(now),
    notInArray(musicEvent.organizerId, blocked),
  );

/** A postponed concert hasn't started, whatever its old date says. */
export const hasStarted = (
  event: { eventStatus: string; startDate: Date },
  now: Date,
): boolean => event.eventStatus !== "postponed" && event.startDate <= now;

/** The same, as a condition for a query. */
export const isUpcoming = (now: Date) =>
  or(gt(musicEvent.startDate, now), eq(musicEvent.eventStatus, "postponed"));

/** Upcoming concerts for the list and the search, soonest first. */
export function findUpcoming(
  db: Db,
  now: Date,
  options: {
    words: string[];
    after?: Position | undefined;
    limit: number;
    blocked: string[];
  },
) {
  const { after } = options;
  return db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(
      and(
        isPublished(now, options.blocked),
        eq(musicEvent.isListed, true),
        isUpcoming(now),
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

/** Also one that isn't listed: the link works. Not one of a blocked organiser. */
export async function findPublished(db: Db, now: Date, id: string) {
  const blocked = await suspendedOrganizers(db);
  return db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(and(isPublished(now, blocked), eq(musicEvent.id, id)));
}

/** Also concerts that aren't published any more: someone can still have an order for one. */
export async function findMusicEvents(
  db: Db,
  ids: string[],
): Promise<MusicEvent[]> {
  const rows = await db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(inArray(musicEvent.id, ids));
  return complete(db, await databaseNow(db), rows);
}

/** What a new order needs to know. Undefined when there is no such published concert. */
export async function findSale(db: Db, musicEventId: string) {
  const now = await databaseNow(db);
  const [found] = await findPublished(db, now, musicEventId);
  if (!found) return undefined;
  const offers = await db
    .select()
    .from(offer)
    .where(eq(offer.musicEventId, musicEventId));
  const seatMaps = await findSeatMaps(db, [found.place.id]);
  return {
    organizerId: found.musicEvent.organizerId,
    /** Read together with the prices: what the customer buys (RFC-006, section 8). */
    version: found.musicEvent.version,
    pricing: await findPricing(db, [musicEventId]),
    offers: offers.map((row) => ({
      id: row.id,
      name: row.name,
      priceInCents: row.priceInCents,
      priceCurrency: row.priceCurrency,
      isForSale: isForSale(row, found.musicEvent, now),
      isWithdrawn: row.offerStatus === "withdrawn",
      /** The area whose seats the customer chooses. Null when there are none to choose. */
      seatedAreaId:
        seatMaps.area(row.seatMapAreaId)?.kind === "seated"
          ? row.seatMapAreaId
          : null,
    })),
  };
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

/** Who plays at these concerts, the main act first. */
export const findPerformers = (db: Db, musicEventIds: string[]) =>
  db
    .select({
      musicEventId: musicEventPerformer.musicEventId,
      id: musicGroup.id,
      name: musicGroup.name,
    })
    .from(musicEventPerformer)
    .innerJoin(musicGroup, eq(musicEventPerformer.musicGroupId, musicGroup.id))
    .where(inArray(musicEventPerformer.musicEventId, musicEventIds))
    .orderBy(asc(musicEventPerformer.position));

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
    findPerformers(db, ids),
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
  const seatMaps = await findSeatMaps(
    db,
    rows.map((row) => row.place.id),
  );

  const changes = await findLastChanges(db, ids);
  const pricing = await findPricing(db, ids);

  return rows.map(({ musicEvent: event, place: location }) => {
    const shown = offers
      .filter((row) => row.musicEventId === event.id)
      .map((row) => {
        // What the customer pays: the price and our fee.
        const { feeInCents, totalInCents } = pricing.ticket(
          { id: event.id, isPublished: event.datePublished !== null },
          row,
        );
        return { ...row, feeInCents, priceInCents: totalInCents };
      })
      .map((row) => ({
        ...row,
        price: price(row.priceInCents),
        seatMapArea: seatMaps.area(row.seatMapAreaId),
        availability: offerAvailability(
          { ...row, left: left.of(row.id) },
          event,
          now,
        ),
      }));
    const open = shown.filter((row) => row.availability !== "saleEnded");
    // Sorted by price, so the first is the lowest. What nobody can buy now counts only when
    // there is nothing else (RFC-002).
    const lowest =
      open.find(
        ({ availability }) =>
          availability === "inStock" || availability === "limitedAvailability",
      ) ?? open[0];
    return {
      id: event.id,
      name: event.name,
      eventStatus: event.eventStatus,
      lastChange: changes.get(event.id) ?? null,
      doorTime: event.doorTime,
      startDate: event.startDate,
      hasStarted: hasStarted(event, now),
      endDate: event.endDate,
      location: withCurrency(location, seatMaps.ofPlace(location.id)),
      organizer: organizer(event.organizerId, organizers),
      performer: performers.filter((row) => row.musicEventId === event.id),
      offers: shown,
      seatMap: seatMaps.map(event.seatMapId),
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

/** Every venue, by name. */
export async function findPlaces(db: Db): Promise<Place[]> {
  const rows = await db
    .select()
    .from(place)
    .orderBy(asc(place.name), asc(place.id));
  const seatMaps = await findSeatMaps(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => withCurrency(row, seatMaps.ofPlace(row.id)));
}

/** Every artist, by name. */
export const findMusicGroups = (db: Db) =>
  db
    .select()
    .from(musicGroup)
    .orderBy(asc(musicGroup.name), asc(musicGroup.id));

export const withCurrency = (
  row: typeof place.$inferSelect,
  seatMap: SeatMap[],
): Place => ({
  ...row,
  seatMap,
  // Only when someone asks: a country without a currency must not break the page of a concert.
  get priceCurrency() {
    return currencyOf(row.addressCountry);
  },
});

// No foreign key crosses a module, so a wrong ID shows here and not as an empty name.
export function organizer(id: string, names: Map<string, string>) {
  const name = names.get(id);
  if (name === undefined)
    throw new Error(`${writeId("Organization", id)} is missing`);
  return { id, name };
}

export const price = (cents: number): string => (cents / 100).toFixed(2);

export async function findOfferConcert(
  db: Db,
  offerId: string,
): Promise<string | undefined> {
  const [found] = await db
    .select({ musicEventId: offer.musicEventId })
    .from(offer)
    .where(eq(offer.id, offerId));
  return found?.musicEventId;
}

/** By ID, also of ticket types that aren't sold any more. */
export async function findOfferNames(
  db: Db,
  ids: string[],
): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: offer.id, name: offer.name })
    .from(offer)
    .where(inArray(offer.id, ids));
  return new Map(rows.map((row) => [row.id, row.name]));
}
