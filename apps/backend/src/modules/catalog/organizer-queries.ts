import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  not,
  or,
} from "drizzle-orm";
import type { Db } from "../../database.ts";
import type {
  OrganizerMusicEvent,
  OrganizerMusicEventList,
  TicketSales,
} from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { findPricing } from "../billing/index.ts";
import {
  isBarredAsShared,
  organizationNames,
  suspendedOrganizers,
  type Permission,
} from "../identity/index.ts";
import { countTickets, type TicketCount } from "../inventory/index.ts";
import { offerAvailability } from "./availability.ts";
import type { Position } from "./cursor.ts";
import { findLastChanges } from "./last-changes.ts";
import {
  databaseNow,
  findPerformers,
  hasStarted,
  isNotGone,
  isUpcoming,
  organizer,
  price,
  withCurrency,
} from "./queries.ts";
import { findSeatMaps } from "./seat-maps.ts";
import { musicEvent, offer, place } from "./tables.ts";

/**
 * Reads everything at one moment. Otherwise a colleague who saves a draft in between could
 * leave a ticket type without its counter.
 */
export const atOneMoment = <Result>(
  db: Db,
  work: (transaction: Db) => Promise<Result>,
): Promise<Result> =>
  db.transaction(work, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });

/** One of the lists of an organiser. The caller must have checked the permission. */
export function findForOrganizer(
  db: Db,
  now: Date,
  options: {
    organizerId: string;
    list: OrganizerMusicEventList;
    after: Position | undefined;
    limit: number;
  },
) {
  const { after } = options;
  const { startDate, id, datePublished } = musicEvent;
  const { where, isNext, order } = {
    // An ID starts with the time it was made (conventions, values), so it sorts by age.
    draft: {
      where: isNull(datePublished),
      isNext: after && lt(id, after.id),
      order: [desc(id)],
    },
    upcoming: {
      where: and(isNotNull(datePublished), isUpcoming(now)),
      isNext:
        after &&
        or(
          gt(startDate, after.startDate),
          and(eq(startDate, after.startDate), gt(id, after.id)),
        ),
      order: [asc(startDate), asc(id)],
    },
    past: {
      where: and(isNotNull(datePublished), not(isUpcoming(now)!)),
      isNext:
        after &&
        or(
          lt(startDate, after.startDate),
          and(eq(startDate, after.startDate), lt(id, after.id)),
        ),
      order: [desc(startDate), desc(id)],
    },
  }[options.list];
  return db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(
      and(
        eq(musicEvent.organizerId, options.organizerId),
        isNotGone(now),
        where,
        isNext,
      ),
    )
    .orderBy(...order)
    .limit(options.limit);
}

/** The caller must still check the permission at its organiser. */
export const findOneForOrganizer = (db: Db, now: Date, id: string) =>
  db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(and(eq(musicEvent.id, id), isNotGone(now)));

/** Adds everything that the organiser sees, with one question per table for all concerts. */
export async function completeForOrganizer(
  db: Db,
  now: Date,
  rows: Awaited<ReturnType<typeof findForOrganizer>>,
  permissions: ReadonlySet<Permission>,
  userId: string,
): Promise<OrganizerMusicEvent[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.musicEvent.id);
  // One by one, because this runs in a transaction, which has one connection.
  const performers = await findPerformers(db, ids);
  const offers = await db
    .select()
    .from(offer)
    .where(inArray(offer.musicEventId, ids))
    .orderBy(asc(offer.priceInCents), asc(offer.name), asc(offer.id));
  const organizers = await organizationNames(
    db,
    rows.map((row) => row.musicEvent.organizerId),
  );
  const counts = await countTickets(db, ids);
  const seatMaps = await findSeatMaps(
    db,
    rows.map((row) => row.place.id),
  );
  const changes = await findLastChanges(db, ids);
  const pricing = await findPricing(db, ids);
  const blocked = await suspendedOrganizers(db);
  // What this caller could do at all, for the flags.
  const may = async (permission: Permission) =>
    permissions.has(permission) &&
    !(await isBarredAsShared(db, userId, permission));
  const mayCancel = await may("MusicEvent.cancel");
  const mayMove = await may("MusicEvent.move");
  const sales = (count: TicketCount, cents: number): TicketSales => ({
    ...count,
    ...(permissions.has("MusicEvent.viewIncome")
      ? { incomeInCents: cents, income: price(cents) }
      : { incomeInCents: null, income: null }),
  });

  return rows.map(({ musicEvent: event, place: venue }) => {
    const location = withCurrency(venue, seatMaps.ofPlace(venue.id));
    const own = offers
      .filter((row) => row.musicEventId === event.id)
      .map((row) => {
        const count = counts.ofOffer(row.id);
        // No foreign key crosses a module, so a missing counter shows here.
        if (!count) throw new Error(`${writeId("Offer", row.id)} has no stock`);
        const cents = count.sold * row.priceInCents - counts.discountOf(row.id);
        return { ...row, count, cents };
      });
    const isOpen =
      event.datePublished !== null &&
      event.createdByUserId !== null &&
      event.eventStatus !== "cancelled" &&
      !hasStarted(event, now);
    return {
      id: event.id,
      lastChange: changes.get(event.id) ?? null,
      isCancellable: isOpen && mayCancel,
      isPostponable: isOpen && mayMove && event.eventStatus === "scheduled",
      isMovable: isOpen && mayMove && !blocked.includes(event.organizerId),
      name: event.name,
      isListed: event.isListed,
      version: event.version,
      eventStatus: event.eventStatus,
      datePublished: event.datePublished,
      isExample: event.createdByUserId === null,
      expires: event.expires,
      hasStarted: hasStarted(event, now),
      doorTime: event.doorTime,
      startDate: event.startDate,
      endDate: event.endDate,
      location,
      organizer: organizer(event.organizerId, organizers),
      performer: performers.filter((row) => row.musicEventId === event.id),
      priceCurrency: location.priceCurrency,
      seatMap: seatMaps.map(event.seatMapId),
      fee: feeOfConcert(pricing, event, location.priceCurrency, own),
      offers: own.map(({ count, cents, ...row }) => ({
        ...row,
        ...customerPrice(
          pricing.ticket(
            { id: event.id, isPublished: event.datePublished !== null },
            row,
          ),
        ),
        seatMapArea: seatMaps.area(row.seatMapAreaId),
        price: price(row.priceInCents),
        availability:
          event.datePublished && row.offerStatus !== "withdrawn"
            ? offerAvailability({ ...row, left: count.left }, event, now)
            : null,
        sales: sales(count, cents),
      })),
      sales: sales(
        counts.ofMusicEvent(event.id),
        own.reduce((total, row) => total + row.cents, 0),
      ),
    };
  });
}

/** Concerts for a list of refund requests, also ones that are gone from the site. */
export async function findOrganizerConcerts(
  db: Db,
  ids: string[],
  permissions: ReadonlySet<Permission>,
  userId: string,
): Promise<OrganizerMusicEvent[]> {
  const rows = await db
    .select({ musicEvent, place })
    .from(musicEvent)
    .innerJoin(place, eq(musicEvent.placeId, place.id))
    .where(inArray(musicEvent.id, ids));
  return completeForOrganizer(
    db,
    await databaseNow(db),
    rows,
    permissions,
    userId,
  );
}

const customerPrice = ({ totalInCents }: { totalInCents: number }) => ({
  customerPriceInCents: totalInCents,
  customerPrice: price(totalInCents),
});

/** The agreed fee, and the promotion that lowers it for the cheapest ticket type. */
function feeOfConcert(
  pricing: Awaited<ReturnType<typeof findPricing>>,
  event: { id: string; datePublished: Date | null },
  priceCurrency: string,
  offers: { priceInCents: number; priceCurrency: string }[],
) {
  const concert = { id: event.id, isPublished: event.datePublished !== null };
  const [cheapest] = offers;
  return {
    ...pricing.rateOf(concert.id, concert.isPublished, priceCurrency),
    promotionName: cheapest
      ? pricing.ticket(concert, cheapest).promotionName
      : null,
  };
}
