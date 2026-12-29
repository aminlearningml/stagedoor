// Cancelling, postponing and moving a concert after publishing (RFC-006, section 8).
import { eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type {
  CancelMusicEventInput,
  MoveMusicEventInput,
  OrganizerMusicEvent,
  PostponeMusicEventInput,
} from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import {
  isBarredAsShared,
  saveAuditEntry,
  type Permission,
} from "../identity/index.ts";
import { countTickets, stopSales } from "../inventory/index.ts";
import { checkNotBlocked, checkVersion, open, show } from "./changes.ts";
import { currencyOf } from "./currency.ts";
import { checkTimes } from "./music-event-rules.ts";
import { hasStarted } from "./queries.ts";
import { musicEvent, musicEventChange, place } from "./tables.ts";

/** Asks the worker to tell the customers, as soon as the transaction is saved. */
export type ChangeSoon = (db: Db, changeId: string) => Promise<void>;

/** A new date is at least so far away, so that customers can still return their tickets. */
const noticeHours = 48;

/** After a move, the money goes back at once until this many days after the change. */
const returnDays = 14;

type Found = Awaited<ReturnType<typeof open>>["found"];
type Change = Omit<
  typeof musicEventChange.$inferInsert,
  "musicEventId" | "version"
>;

export const cancelMusicEvent = (
  db: Db,
  changeSoon: ChangeSoon,
  userId: string,
  input: CancelMusicEventInput,
): Promise<OrganizerMusicEvent> =>
  change(db, changeSoon, userId, input.musicEventId, "MusicEvent.cancel", {
    action: "MusicEvent.cancelled",
    async decide(transaction, found, now) {
      if (found.eventStatus === "cancelled") return undefined;
      checkStillOn(found, now);
      checkVersion(found, input.version);
      // Before anything else commits: a purchase that is under way now ends first.
      await stopSales(transaction, found.id);
      return {
        fields: { eventStatus: "cancelled" as const },
        change: { kind: "cancelled" as const },
      };
    },
  });

export const postponeMusicEvent = (
  db: Db,
  changeSoon: ChangeSoon,
  userId: string,
  input: PostponeMusicEventInput,
): Promise<OrganizerMusicEvent> =>
  change(db, changeSoon, userId, input.musicEventId, "MusicEvent.move", {
    action: "MusicEvent.postponed",
    async decide(_transaction, found, now) {
      if (found.eventStatus === "postponed") return undefined;
      checkStillOn(found, now);
      if (found.eventStatus === "rescheduled")
        throw refusal(
          "alreadyMoved",
          "This concert has a new date already: move it again instead",
        );
      checkVersion(found, input.version);
      return {
        fields: { eventStatus: "postponed" as const },
        change: { kind: "postponed" as const },
      };
    },
  });

export const moveMusicEvent = (
  db: Db,
  changeSoon: ChangeSoon,
  userId: string,
  input: MoveMusicEventInput,
): Promise<OrganizerMusicEvent> =>
  change(db, changeSoon, userId, input.musicEventId, "MusicEvent.move", {
    action: "MusicEvent.moved",
    async decide(transaction, found, now) {
      const placeId = readId("Place", input.placeId);
      const doorTime = input.doorTime ?? null;
      const endDate = input.endDate ?? null;
      const wasPostponed = found.eventStatus === "postponed";
      const isSameDate = +input.startDate === +found.startDate;
      const isSamePlace = placeId === found.placeId;
      const isSameTimes =
        +(doorTime ?? 0) === +(found.doorTime ?? 0) &&
        +(endDate ?? 0) === +(found.endDate ?? 0);
      if (!wasPostponed && isSameDate && isSamePlace && isSameTimes)
        return undefined;
      checkStillOn(found, now);
      await checkNotBlocked(transaction, found.organizerId);
      checkVersion(found, input.version);

      const [venue] = placeId
        ? await transaction.select().from(place).where(eq(place.id, placeId))
        : [];
      if (!venue) throw wrongField("placeId", "We can't find this venue");
      if (!isSamePlace) await checkNewPlace(transaction, found, venue);
      checkTimes(input, now);
      if (!wasPostponed && isSameDate && isSamePlace)
        throw wrongField(
          "startDate",
          "Choose another date or venue: the other times can't change alone",
        );

      // A postponed concert always becomes rescheduled, also with the old date.
      const isNewDate = wasPostponed || !isSameDate;
      if (isNewDate && +input.startDate - +now < noticeHours * 3_600_000)
        throw wrongField(
          "startDate",
          `A new date is at least ${noticeHours} hours away`,
        );
      const deadline = new Date(+now + returnDays * 86_400_000);
      return {
        fields: {
          placeId: venue.id,
          doorTime,
          startDate: input.startDate,
          endDate,
          eventStatus: isNewDate ? ("rescheduled" as const) : found.eventStatus,
        },
        change: {
          kind: isNewDate
            ? ("rescheduled" as const)
            : ("placeChanged" as const),
          previousStartDate: isSameDate ? null : found.startDate,
          newStartDate: isSameDate ? null : input.startDate,
          previousPlaceId: isSamePlace ? null : found.placeId,
          newPlaceId: isSamePlace ? null : venue.id,
          refundDeadlineDate:
            deadline < input.startDate ? deadline : input.startDate,
        },
      };
    },
  });

/**
 * One change of a published concert, in one transaction. `decide` checks what is its own, and
 * gives nothing when the concert is already so.
 */
const change = (
  db: Db,
  changeSoon: ChangeSoon,
  userId: string,
  readableId: string,
  permission: Permission,
  {
    action,
    decide,
  }: {
    action: `MusicEvent.${"cancelled" | "postponed" | "moved"}`;
    decide: (
      transaction: Db,
      found: Found,
      now: Date,
    ) => Promise<
      | { fields: Partial<typeof musicEvent.$inferInsert>; change: Change }
      | undefined
    >;
  },
): Promise<OrganizerMusicEvent> =>
  db.transaction(async (transaction) => {
    const { found, now, permissions } = await open(
      transaction,
      userId,
      readId("MusicEvent", readableId),
      permission,
      undefined,
      async () => {
        if (await isBarredAsShared(transaction, userId, permission))
          throw refusal(
            "sharedAccount",
            "A shared demo account can't do this: make your own account",
          );
      },
    );
    if (!found.datePublished)
      throw refusal("notPublished", "This concert isn't published yet");
    const decided = await decide(transaction, found, now);
    if (decided) {
      const version = found.version + 1;
      await transaction
        .update(musicEvent)
        .set({ ...decided.fields, version })
        .where(eq(musicEvent.id, found.id));
      const [added] = await transaction
        .insert(musicEventChange)
        .values({ ...decided.change, musicEventId: found.id, version })
        .returning({ id: musicEventChange.id });
      await saveAuditEntry(transaction, {
        userId,
        organizerId: found.organizerId,
        action,
        subjectId: found.id,
      });
      await changeSoon(transaction, added!.id);
    }
    return show(transaction, now, found.id, permissions, userId);
  });

function checkStillOn(found: Found, now: Date): void {
  if (found.eventStatus === "cancelled")
    throw refusal("concertCancelled", "This concert is cancelled");
  if (hasStarted(found, now))
    throw refusal("concertStarted", "This concert has started");
}

async function checkNewPlace(
  db: Db,
  found: Found,
  venue: typeof place.$inferSelect,
): Promise<void> {
  if (found.seatMapId)
    throw wrongPlace("A concert with numbered seats stays at its venue");
  const [old] = await db
    .select()
    .from(place)
    .where(eq(place.id, found.placeId));
  if (currencyOf(venue.addressCountry) !== currencyOf(old!.addressCountry))
    throw wrongPlace("The new venue must use the same currency");
  const { capacity } = (await countTickets(db, [found.id])).ofMusicEvent(
    found.id,
  );
  if (capacity > venue.maximumAttendeeCapacity)
    throw wrongPlace(`This venue has ${venue.maximumAttendeeCapacity} places`);
}

const wrongPlace = (message: string) => wrongField("placeId", message);
