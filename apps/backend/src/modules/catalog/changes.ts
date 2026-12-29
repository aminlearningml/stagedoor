// How an organiser makes, changes and publishes a concert (RFC-004, section 7).
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type {
  CreateMusicEventInput,
  DeleteMusicEventInput,
  MusicEventInput,
  OrganizerMusicEvent,
  PauseOfferInput,
  PublishMusicEventInput,
  UpdateMusicEventInput,
} from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { saveTerms } from "../billing/index.ts";
import {
  checkText,
  findOrganizerStanding,
  findPermissions,
  saveAuditEntry,
  type Permission,
} from "../identity/index.ts";
import { removePlaces, replacePlaces } from "../inventory/index.ts";
import { currencyOf } from "./currency.ts";
import { checkMusicEvent, isReady } from "./music-event-rules.ts";
import { findSeatMaps } from "./seat-maps.ts";
import {
  completeForOrganizer,
  findOneForOrganizer,
} from "./organizer-queries.ts";
import { databaseNow, isNotGone, isUpcoming } from "./queries.ts";
import {
  musicEvent,
  musicEventPerformer,
  musicGroup,
  offer,
  place,
} from "./tables.ts";

/** How many concerts of visitors an organiser keeps. The oldest makes room. */
const mostOfVisitors = 15;
const oneDay = 86_400_000;
/** How many concerts that are not over an own organiser can have. */
const mostOfOwn = 50;

export const createDraft = (
  db: Db,
  userId: string,
  input: CreateMusicEventInput,
): Promise<OrganizerMusicEvent> =>
  db.transaction(async (transaction) => {
    const organizerId = readId("Organization", input.organizerId);
    const permissions =
      organizerId && (await findPermissions(transaction, userId, organizerId));
    if (!permissions) throw refusal("notFound", "We can't find this organiser");
    checkMay(permissions, "MusicEvent.edit");
    const { isListed } = await checkNotBlocked(transaction, organizerId);

    const now = await databaseNow(transaction);
    const draft = await read(transaction, now, input.musicEvent, isListed);
    if (!isListed) await checkRoom(transaction, now, organizerId);
    const [added] = await transaction
      .insert(musicEvent)
      .values({
        ...draft.fields,
        organizerId,
        eventStatus: "scheduled",
        createdByUserId: userId,
        isListed,
        // Only what visitors make at a demo organiser disappears (RFC-005, section 7).
        expires: isListed ? new Date(now.getTime() + oneDay) : null,
      })
      .returning({ id: musicEvent.id });
    const { id } = added!;
    await saveDetails(transaction, id, draft);
    if (isListed) await makeRoom(transaction, now, organizerId, id);
    await saveAuditEntry(transaction, {
      userId,
      organizerId,
      action: "MusicEvent.created",
      subjectId: id,
    });
    return show(transaction, now, id, permissions, userId);
  });

export const updateDraft = (
  db: Db,
  userId: string,
  input: UpdateMusicEventInput,
): Promise<OrganizerMusicEvent> =>
  db.transaction(async (transaction) => {
    const { found, now, permissions } = await openDraft(
      transaction,
      userId,
      input,
    );
    const { isListed } = await checkNotBlocked(transaction, found.organizerId);
    const draft = await read(transaction, now, input.musicEvent, isListed);
    await removeDetails(transaction, found.id);
    await transaction
      .update(musicEvent)
      .set({ ...draft.fields, version: found.version + 1 })
      .where(eq(musicEvent.id, found.id));
    await saveDetails(transaction, found.id, draft);
    await saveAuditEntry(transaction, {
      userId,
      organizerId: found.organizerId,
      action: "MusicEvent.updated",
      subjectId: found.id,
    });
    return show(transaction, now, found.id, permissions, userId);
  });

/** Gives the UUID of the draft that is no longer there. */
export const deleteDraft = (
  db: Db,
  userId: string,
  input: DeleteMusicEventInput,
): Promise<string> =>
  db.transaction(async (transaction) => {
    const { found } = await openDraft(transaction, userId, input);
    await removeDetails(transaction, found.id);
    await removePlaces(transaction, found.id);
    await transaction.delete(musicEvent).where(eq(musicEvent.id, found.id));
    await saveAuditEntry(transaction, {
      userId,
      organizerId: found.organizerId,
      action: "MusicEvent.deleted",
      subjectId: found.id,
    });
    return found.id;
  });

export const publish = (
  db: Db,
  userId: string,
  input: PublishMusicEventInput,
): Promise<OrganizerMusicEvent> =>
  db.transaction(async (transaction) => {
    const { found, now, permissions } = await open(
      transaction,
      userId,
      readId("MusicEvent", input.musicEventId),
      "MusicEvent.publish",
    );
    await checkNotBlocked(transaction, found.organizerId);
    // A retry succeeds, whatever version it carries.
    if (!found.datePublished) {
      checkVersion(found, input.version);
      const offers = await transaction
        .select()
        .from(offer)
        .where(eq(offer.musicEventId, found.id));
      if (!isReady(found, offers, now))
        throw refusal(
          "notReady",
          "Add a ticket type that is still for sale, and a start in the future",
        );
      // The fee of this moment, which the concert keeps.
      await saveTerms(transaction, {
        musicEventId: found.id,
        organizerId: found.organizerId,
        priceCurrency: offers[0]!.priceCurrency,
      });
      await transaction
        .update(musicEvent)
        .set({ datePublished: now })
        .where(eq(musicEvent.id, found.id));
      await saveAuditEntry(transaction, {
        userId,
        organizerId: found.organizerId,
        action: "MusicEvent.published",
        subjectId: found.id,
      });
    }
    return show(transaction, now, found.id, permissions, userId);
  });

/** Pauses the sale of a ticket type, or starts it again. */
export const setPaused = (
  db: Db,
  userId: string,
  input: PauseOfferInput,
  isPaused: boolean,
): Promise<OrganizerMusicEvent> =>
  db.transaction(async (transaction) => {
    const offerId = readId("Offer", input.offerId);
    const findOffer = async () => {
      if (!offerId) return undefined;
      const [one] = await transaction
        .select()
        .from(offer)
        .where(eq(offer.id, offerId));
      return one;
    };
    const notFound = refusal("notFound", "We can't find this ticket type");
    const { found, now, permissions } = await open(
      transaction,
      userId,
      (await findOffer())?.musicEventId,
      "Offer.pause",
      notFound,
    );
    if (!found.datePublished)
      throw refusal("notPublished", "This concert isn't published yet");
    if (!isPaused) await checkNotBlocked(transaction, found.organizerId);
    // Again, now that the concert is locked: a colleague may have changed it just before.
    const chosen = await findOffer();
    if (!chosen) throw notFound;
    if (!isPaused && chosen.offerStatus === "withdrawn")
      throw refusal("notForSale", "This ticket type is withdrawn");
    if (chosen.offerStatus === (isPaused ? "active" : "paused")) {
      await transaction
        .update(offer)
        .set({ offerStatus: isPaused ? "paused" : "active" })
        .where(eq(offer.id, chosen.id));
      await saveAuditEntry(transaction, {
        userId,
        organizerId: found.organizerId,
        action: isPaused ? "Offer.paused" : "Offer.resumed",
        subjectId: chosen.id,
      });
    }
    return show(transaction, now, found.id, permissions, userId);
  });

/**
 * Locks a concert that this user may change, so two changes of it happen one after the other.
 * A purchase doesn't lock it, and so never waits for the dashboard.
 */
export async function open(
  db: Db,
  userId: string,
  id: string | undefined,
  permission: Permission,
  notFound = refusal("notFound", "We can't find this concert"),
  /** Runs after the permission, before we say that it is an example. */
  checkFirst?: () => Promise<void>,
) {
  const now = await databaseNow(db);
  // Without its venue: when we wait for a colleague who moves the concert to another one,
  // PostgreSQL would look for the new row next to the old venue, and find nothing.
  const [found] = id
    ? await db
        .select()
        .from(musicEvent)
        .where(and(eq(musicEvent.id, id), isNotGone(now)))
        .for("update")
    : [];
  const permissions =
    found && (await findPermissions(db, userId, found.organizerId));
  if (!permissions) throw notFound;
  checkMay(permissions, permission);
  await checkFirst?.();
  if (found.createdByUserId === null)
    throw refusal("exampleConcert", "Nobody can change one of our examples");
  return { found, now, permissions };
}

async function openDraft(
  db: Db,
  userId: string,
  input: { musicEventId: string; version: number },
) {
  const opened = await open(
    db,
    userId,
    readId("MusicEvent", input.musicEventId),
    "MusicEvent.edit",
  );
  if (opened.found.datePublished)
    throw refusal("alreadyPublished", "This concert is already published");
  checkVersion(opened.found, input.version);
  return opened;
}

function checkMay(
  permissions: ReadonlySet<Permission>,
  permission: Permission,
): void {
  if (!permissions.has(permission))
    throw refusal("forbidden", "Your role doesn't allow this");
}

export async function checkNotBlocked(db: Db, organizerId: string) {
  const standing = await findOrganizerStanding(db, organizerId);
  if (standing.isBlocked)
    throw refusal("organizerBlocked", "This organiser is blocked");
  return standing;
}

/** An own organiser's concerts stay, so there is a limit on those that are not over. */
async function checkRoom(
  db: Db,
  now: Date,
  organizerId: string,
): Promise<void> {
  // One after the other, so that two at once can't both take the last place.
  await lockOrganizerConcerts(db, organizerId);
  const current = await db
    .select({ id: musicEvent.id })
    .from(musicEvent)
    .where(
      and(
        eq(musicEvent.organizerId, organizerId),
        or(isNull(musicEvent.datePublished), isUpcoming(now)),
      ),
    )
    .limit(mostOfOwn);
  if (current.length >= mostOfOwn)
    throw refusal(
      "concertLimit",
      `An organiser can have ${mostOfOwn} concerts that are not over`,
    );
}

/** Held until the transaction ends. */
const lockOrganizerConcerts = (db: Db, organizerId: string) =>
  db.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${organizerId}, 0))`,
  );

export function checkVersion(
  found: { version: number },
  version: number,
): void {
  if (found.version !== version)
    throw refusal("changedMeanwhile", "A colleague changed this concert");
}

type Draft = Awaited<ReturnType<typeof read>>;

/** Checks the input, and turns it into what the tables need. */
async function read(
  db: Db,
  now: Date,
  input: MusicEventInput,
  isListed: boolean,
) {
  const groupIds = input.performerIds.map((id) => readId("MusicGroup", id));
  const groups = await db
    .select()
    .from(musicGroup)
    .where(
      inArray(
        musicGroup.id,
        groupIds.filter((id) => id !== undefined),
      ),
    );
  const performers = groupIds.map((id) => groups.find((one) => one.id === id));
  const placeId = readId("Place", input.placeId);
  const [location] = placeId
    ? await db.select().from(place).where(eq(place.id, placeId))
    : [];
  const seatMaps = await findSeatMaps(db, location ? [location.id] : []);
  const seatMapId =
    input.seatMapId == null ? null : readId("SeatMap", input.seatMapId);
  const map = seatMaps.map(seatMapId ?? null) ?? undefined;
  checkMusicEvent(input, {
    now,
    performersExist: performers.map(Boolean),
    place: location,
    seatMap: map,
  });
  // A demo organiser has no free text: everybody can use it (RFC-004, section 4).
  if (isListed && input.name != null)
    throw wrongField("name", "A demo organiser takes the name of the main act");
  const name =
    input.name == null
      ? performers[0]!.name
      : checkText("name", input.name, { min: 1, max: 100 });
  return {
    fields: {
      placeId: location!.id,
      name,
      seatMapId: map?.id ?? null,
      doorTime: input.doorTime ?? null,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
    },
    musicGroupIds: performers.map((one) => one!.id),
    priceCurrency: currencyOf(location!.addressCountry),
    // Without a map one pool of places, and with one a pool for each area with a ticket type.
    pools: map
      ? map.area
          .filter((area) =>
            input.offers.some((one) => readArea(one.seatMapAreaId) === area.id),
          )
          .map((area) => ({
            seatMapAreaId: area.id,
            name: area.name,
            capacity: area.capacity,
          }))
      : [{ seatMapAreaId: null, name: "Places", capacity: input.capacity! }],
    offers: input.offers.map((one) => ({
      ...one,
      seatMapAreaId: readArea(one.seatMapAreaId),
    })),
  };
}

const readArea = (id: string | null | undefined): string | null =>
  id == null ? null : (readId("SeatMapArea", id) ?? null);

/** Who plays, the ticket types and the places. */
async function saveDetails(
  db: Db,
  musicEventId: string,
  draft: Draft,
): Promise<void> {
  await db.insert(musicEventPerformer).values(
    draft.musicGroupIds.map((musicGroupId, position) => ({
      musicEventId,
      musicGroupId,
      position,
    })),
  );
  const added =
    draft.offers.length === 0
      ? []
      : await db
          .insert(offer)
          .values(
            draft.offers.map((one) => ({
              musicEventId,
              name: one.name,
              priceInCents: one.priceInCents,
              priceCurrency: draft.priceCurrency,
              validFrom: one.validFrom,
              validThrough: one.validThrough ?? null,
              seatMapAreaId: one.seatMapAreaId,
              offerStatus: "active" as const,
            })),
          )
          .returning({ id: offer.id });
  await replacePlaces(
    db,
    musicEventId,
    draft.pools,
    draft.offers.map((one, index) => ({
      offerId: added[index]!.id,
      seatMapAreaId: one.seatMapAreaId,
      capacity: one.capacity,
    })),
  );
}

/** Not the places: Inventory replaces or removes those. */
async function removeDetails(db: Db, musicEventId: string): Promise<void> {
  await db
    .delete(musicEventPerformer)
    .where(eq(musicEventPerformer.musicEventId, musicEventId));
  await db.delete(offer).where(eq(offer.musicEventId, musicEventId));
}

/** The oldest concerts of visitors disappear, so nobody can fill the demo for others. */
async function makeRoom(
  db: Db,
  now: Date,
  organizerId: string,
  newId: string,
): Promise<void> {
  const ids = (where?: SQL) =>
    db
      .select({ id: musicEvent.id })
      .from(musicEvent)
      .where(
        and(
          eq(musicEvent.organizerId, organizerId),
          isNotNull(musicEvent.createdByUserId),
          gt(musicEvent.expires, now),
          where,
        ),
      );
  // An ID starts with the time it was made (conventions, values), so it sorts by age.
  const tooMany = (
    await ids().orderBy(desc(musicEvent.id)).offset(mostOfVisitors)
  )
    .map((row) => row.id)
    // Others can finish 15 newer ones while this one is being made. Its maker must still see it.
    .filter((id) => id !== newId);
  if (tooMany.length === 0) return;
  // Locked in one order, so two people who do this at once can't wait for each other forever.
  const locked = await ids(inArray(musicEvent.id, tooMany))
    .orderBy(asc(musicEvent.id))
    .for("update");
  // Only those: someone else may have removed the others just now, and still hold their locks.
  if (locked.length === 0) return;
  await db
    .update(musicEvent)
    .set({ expires: now })
    .where(
      inArray(
        musicEvent.id,
        locked.map((row) => row.id),
      ),
    );
}

/** The concert as it is after the change, in the same transaction. */
export async function show(
  db: Db,
  now: Date,
  id: string,
  permissions: ReadonlySet<Permission>,
  userId: string,
): Promise<OrganizerMusicEvent> {
  const rows = await findOneForOrganizer(db, now, id);
  const [found] = await completeForOrganizer(
    db,
    now,
    rows,
    permissions,
    userId,
  );
  return found!;
}
