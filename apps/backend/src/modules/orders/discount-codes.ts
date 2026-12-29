// The codes of an organiser for one concert (RFC-007, section 8).
import { and, asc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type {
  CreateDiscountCodeInput,
  DiscountCode,
  DiscountedOffer,
} from "../../generated/graphql.ts";
import { readId, writeId } from "../../ids.ts";
import { findDashboardConcert, findSale, price } from "../catalog/index.ts";
import {
  currentDashboardUser,
  findOrganizerStanding,
  findPermissions,
  isBarredAsShared,
  saveAuditEntry,
} from "../identity/index.ts";
import { discountCode } from "./tables.ts";

const mostPerConcert = 50;

/** Capitals or not. */
export const normalCode = (code: string): string => code.trim().toUpperCase();

/** It is on, in its period and not used up. By the database's clock. */
const works = (musicEventId: string, code: string) =>
  and(
    eq(discountCode.musicEventId, musicEventId),
    // PostgreSQL can't hold the character 0.
    eq(discountCode.code, normalCode(code).replaceAll("\0", "")),
    eq(discountCode.discountStatus, "active"),
    lte(discountCode.validFrom, sql`now()`),
    or(
      isNull(discountCode.validThrough),
      gte(discountCode.validThrough, sql`now()`),
    ),
    lt(discountCode.uses, discountCode.maximumUses),
  );

/**
 * Uses the code once, in the transaction of the order. Checking and counting is one statement,
 * so a code is never used more often than its maximum.
 */
export async function takeCode(db: Db, musicEventId: string, code: string) {
  const [taken] = await db
    .update(discountCode)
    .set({ uses: sql`${discountCode.uses} + 1` })
    .where(works(musicEventId, code))
    .returning();
  // One answer for every reason, so nobody learns which codes exist.
  if (!taken) throw refusal("codeNotValid", "This code doesn't work");
  return taken;
}

export async function findDiscountedOffers(
  db: Db,
  musicEventId: string,
  code: string,
): Promise<DiscountedOffer[] | null> {
  const id = readId("MusicEvent", musicEventId);
  const sale = id && (await findSale(db, id));
  if (!id || !sale) return null;
  const [found] = await db.select().from(discountCode).where(works(id, code));
  if (!found) return null;
  return sale.offers
    .filter((offer) => offer.isForSale)
    .map((offer) => {
      const { discountInCents, totalInCents } = sale.pricing.ticket(
        { id, isPublished: true },
        offer,
        found,
      );
      return {
        offerId: writeId("Offer", offer.id),
        discountInCents,
        priceInCents: totalInCents,
        price: price(totalInCents),
      };
    });
}

export const findCodes = (
  db: Db,
  musicEventId: string,
): Promise<DiscountCode[]> =>
  db
    .select()
    .from(discountCode)
    .where(eq(discountCode.musicEventId, musicEventId))
    .orderBy(asc(discountCode.id));

/** The concert, when this user has this permission at its organiser. */
export async function openConcert(
  db: Db,
  userId: string,
  musicEventId: string | undefined,
  needed: "DiscountCode.edit" | "TicketInvitation.edit",
  notFound = refusal("notFound", "We can't find this concert"),
) {
  const concert =
    musicEventId && (await findDashboardConcert(db, musicEventId));
  const permissions =
    concert && (await findPermissions(db, userId, concert.organizerId));
  if (!permissions) throw notFound;
  if (!permissions.has(needed))
    throw refusal("forbidden", "Your role doesn't allow this");
  if (await isBarredAsShared(db, userId, needed))
    throw refusal(
      "sharedAccount",
      "A shared demo account can't do this: make your own account",
    );
  return concert;
}

export async function checkNotBlocked(
  db: Db,
  organizerId: string,
): Promise<void> {
  if ((await findOrganizerStanding(db, organizerId)).isBlocked)
    throw refusal("organizerBlocked", "This organiser is blocked");
}

export async function createCode(
  db: Db,
  caller: Caller,
  input: CreateDiscountCodeInput,
): Promise<DiscountCode> {
  const userId = await currentDashboardUser(db, caller);
  const musicEventId = readId("MusicEvent", input.musicEventId);
  return db.transaction(async (transaction) => {
    const { organizerId } = await openConcert(
      transaction,
      userId,
      musicEventId,
      "DiscountCode.edit",
    );
    await checkNotBlocked(transaction, organizerId);
    const code = normalCode(input.code);
    const { kind, value, maximumUses, validFrom } = input;
    const validThrough = input.validThrough ?? null;
    if (!/^[A-Z0-9]{4,20}$/.test(code))
      throw wrongField("code", "Use 4 to 20 letters and digits");
    const most = kind === "percentage" ? 90 : 100_000;
    if (value < 1 || value > most)
      throw wrongField("value", `From 1 to ${most}`);
    if (maximumUses < 1 || maximumUses > 100_000)
      throw wrongField("maximumUses", "From 1 to 100000");
    if (validThrough && validThrough <= validFrom)
      throw wrongField("validThrough", "It must end after it starts");
    // One after the other, so that two at once can't both take the last place.
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`discountCode ${musicEventId}`}, 0))`,
    );
    const others = await transaction
      .select({ code: discountCode.code })
      .from(discountCode)
      .where(eq(discountCode.musicEventId, musicEventId!));
    if (others.some((one) => one.code === code))
      throw refusal("codeTaken", "This concert has this code already");
    if (others.length >= mostPerConcert)
      throw refusal("codeLimit", `A concert can have ${mostPerConcert} codes`);
    const [added] = await transaction
      .insert(discountCode)
      .values({
        musicEventId: musicEventId!,
        code,
        kind,
        value,
        validFrom,
        validThrough,
        maximumUses,
      })
      .returning();
    await saveAuditEntry(transaction, {
      userId,
      organizerId,
      action: "DiscountCode.created",
      subjectId: added!.id,
    });
    return added!;
  });
}

/** Pausing or resuming twice changes nothing. */
export async function setCodePaused(
  db: Db,
  caller: Caller,
  readableId: string,
  isPaused: boolean,
): Promise<DiscountCode> {
  const userId = await currentDashboardUser(db, caller);
  const notFound = refusal("notFound", "We can't find this code");
  const id = readId("DiscountCode", readableId);
  if (!id) throw notFound;
  return db.transaction(async (transaction) => {
    const ofCode = eq(discountCode.id, id);
    const [found] = await transaction
      .select()
      .from(discountCode)
      .where(ofCode)
      .for("update");
    const { organizerId } = await openConcert(
      transaction,
      userId,
      found?.musicEventId,
      "DiscountCode.edit",
      notFound,
    );
    if (!isPaused) await checkNotBlocked(transaction, organizerId);
    const discountStatus = isPaused ? "paused" : "active";
    if (found!.discountStatus === discountStatus) return found!;
    await transaction
      .update(discountCode)
      .set({ discountStatus })
      .where(ofCode);
    await saveAuditEntry(transaction, {
      userId,
      organizerId,
      action: isPaused ? "DiscountCode.paused" : "DiscountCode.resumed",
      subjectId: id,
    });
    return { ...found!, discountStatus };
  });
}
