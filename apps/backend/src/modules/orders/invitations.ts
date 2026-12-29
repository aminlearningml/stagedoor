// Links that give tickets to one person (RFC-007, section 11). Here those of an organiser.
import { and, desc, eq } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type {
  AcceptTicketInvitationInput,
  MutationResolvers,
  Order,
  OrganizerMusicEventResolvers,
  QueryResolvers,
  ShareOfferInput,
  TicketInvitation,
  TicketResolvers,
} from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import {
  databaseNow,
  findConcertState,
  findDashboardConcert,
  findMusicEvents,
  findOfferConcert,
  findOfferNames,
  findOrganizerConcerts,
  findSale,
  findSeats,
  hasStarted,
  price,
} from "../catalog/index.ts";
import {
  currentCustomer,
  currentDashboardUser,
  findCustomer,
  findKnownAccount,
  findOrganizerStanding,
  findPermissions,
  hashOf,
  isBarredAsShared,
  newSecret,
  saveAuditEntry,
  saveEmail,
} from "../identity/index.ts";
import {
  countInvitationTickets,
  findInvitationSeats,
  findTicketPlaces,
  holdTickets,
  takeInvitationHold,
} from "../inventory/index.ts";
import type { SendSoon } from "../notifications/index.ts";
import { chooseEmail } from "./accounts.ts";
import {
  acceptOwnLink,
  findWorkingTicket,
  isShareable,
  shareTicket,
  withdrawOwnLink,
} from "./customer-links.ts";
import { checkNotBlocked, openConcert } from "./discount-codes.ts";
import { completeOrder } from "./finish.ts";
import { closeInvitation } from "./invitation-jobs.ts";
import { checkLabel, isOpen, linkDays, linkExpired } from "./link-rules.ts";
import { checkSeats } from "./place-order.ts";
import { findOrders, hasId, isOf } from "./queries.ts";
import {
  order,
  orderItem,
  sharedTicketLimit,
  ticketInvitation,
} from "./tables.ts";
import { findLinks } from "./transfers.ts";

const mostShared = 10;
const mostPerLink = 4;
const day = 86_400_000;

type Invitation = typeof ticketInvitation.$inferSelect;

/** As the API shows them. */
async function show(db: Db, rows: Invitation[]): Promise<TicketInvitation[]> {
  const names = await findOfferNames(
    db,
    rows.map((row) => row.offerId),
  );
  const places = await findInvitationSeats(
    db,
    rows.map((row) => row.id),
  );
  // A link of a customer holds nothing: its seat is that of the ticket.
  const shared = await findTicketPlaces(
    db,
    rows.flatMap((row) => row.ticketId ?? []),
  );
  for (const row of rows) {
    const seatId = shared.find((one) => one.ticketId === row.ticketId)?.seatId;
    if (seatId) places.push({ ticketInvitationId: row.id, seatId });
  }
  const seats = await findSeats(
    db,
    places.map((place) => place.seatId),
  );
  const now = await databaseNow(db);
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    kind: row.kind,
    invitationStatus:
      row.invitationStatus === "open" && !isOpen(row, now)
        ? "expired"
        : row.invitationStatus,
    offerName: names.get(row.offerId)!,
    ticketCount: row.ticketCount,
    seats: places
      .filter((place) => place.ticketInvitationId === row.id)
      .map((place) => seats.find((one) => one.id === place.seatId)!),
    expires: row.expires,
  }));
}

const ofOrganizer = (musicEventId: string) =>
  and(
    eq(ticketInvitation.musicEventId, musicEventId),
    eq(ticketInvitation.sharedBy, "organizer"),
  );

/** The tickets of open links, and of accepted ones that are held or valid. */
async function countShared(db: Db, musicEventId: string): Promise<number> {
  const rows = await db
    .select({ id: ticketInvitation.id })
    .from(ticketInvitation)
    .where(ofOrganizer(musicEventId));
  const counts = await countInvitationTickets(
    db,
    rows.map((row) => row.id),
  );
  return [...counts.values()].reduce((total, one) => total + one, 0);
}

/** A published concert that isn't over, cancelled or started. */
async function checkShareable(db: Db, musicEventId: string) {
  const sale = await findSale(db, musicEventId);
  const concert = sale && (await findConcertState(db, musicEventId));
  if (!sale || !concert)
    throw refusal("notPublished", "This concert isn't published");
  if (concert.eventStatus === "cancelled")
    throw refusal("concertCancelled", "This concert is cancelled");
  const now = await databaseNow(db);
  if (hasStarted(concert, now))
    throw refusal("concertStarted", "This concert has started");
  // A postponed concert has no date to stop at.
  const week = now.getTime() + linkDays * day;
  const expires = new Date(
    concert.eventStatus === "postponed"
      ? week
      : Math.min(week, concert.startDate.getTime()),
  );
  return { sale, expires };
}

async function setSharedTicketLimit(
  db: Db,
  userId: string,
  input: { musicEventId: string; ticketLimit: number },
): Promise<{ musicEventId: string; organizerId: string }> {
  const musicEventId = readId("MusicEvent", input.musicEventId);
  return db.transaction(async (transaction) => {
    const { organizerId } = await openConcert(
      transaction,
      userId,
      musicEventId,
      "TicketInvitation.edit",
    );
    const { ticketLimit } = input;
    if (ticketLimit < 0 || ticketLimit > mostShared)
      throw wrongField("ticketLimit", `From 0 to ${mostShared}`);
    // Takes the lock on the row, so a link that is being made is counted.
    await transaction
      .insert(sharedTicketLimit)
      .values({ musicEventId: musicEventId!, ticketLimit })
      .onConflictDoUpdate({
        target: sharedTicketLimit.musicEventId,
        set: { ticketLimit },
      });
    if (ticketLimit < (await countShared(transaction, musicEventId!)))
      throw wrongField("ticketLimit", "You have shared more than this already");
    return { musicEventId: musicEventId!, organizerId };
  });
}

async function shareOffer(db: Db, caller: Caller, input: ShareOfferInput) {
  const userId = await currentDashboardUser(db, caller);
  const offerId = readId("Offer", input.offerId);
  const notFound = refusal("notFound", "We can't find this ticket type");
  const musicEventId = offerId && (await findOfferConcert(db, offerId));
  if (!offerId || !musicEventId) throw notFound;
  const { organizerId } = await openConcert(
    db,
    userId,
    musicEventId,
    "TicketInvitation.edit",
    notFound,
  );
  const label = checkLabel(input.label);
  const { ticketCount, kind } = input;
  if (ticketCount < 1 || ticketCount > mostPerLink)
    throw wrongField("ticketCount", `From 1 to ${mostPerLink}`);
  const sent = input.seatIds ?? [];
  if (sent.length > mostPerLink)
    throw wrongField("seatIds", "Choose one seat for each ticket");
  const seatIds = sent.map((id, position) => {
    const seatId = readId("Seat", id);
    if (!seatId)
      throw wrongField(`seatIds.${position}`, "We can't find this seat");
    return seatId;
  });
  // Also here: the concerts of a blocked organiser look unpublished below.
  await checkNotBlocked(db, organizerId);
  const { sale, expires } = await checkShareable(db, musicEventId);
  const offer = sale.offers.find((one) => one.id === offerId);
  // Paused, or its sale is over: that is how an organiser gives away what is left.
  if (!offer) throw notFound;
  if (offer.isWithdrawn)
    throw refusal("notForSale", "These tickets aren't on sale any more");
  await checkSeats(
    db,
    [{ ...offer, orderQuantity: ticketCount, seatIds }],
    () => "seatIds",
  );

  const code = newSecret();
  const invitation = await db.transaction(async (transaction) => {
    await checkNotBlocked(transaction, organizerId);
    // Two links at once can't pass the limit.
    const [limit] = await transaction
      .select()
      .from(sharedTicketLimit)
      .where(eq(sharedTicketLimit.musicEventId, musicEventId))
      .for("update");
    const shared = await countShared(transaction, musicEventId);
    if (shared + ticketCount > (limit?.ticketLimit ?? 0))
      throw refusal(
        "shareLimit",
        "This is more than you chose to share for this concert",
      );
    const [added] = await transaction
      .insert(ticketInvitation)
      .values({
        sharedBy: "organizer",
        kind,
        musicEventId,
        offerId,
        label,
        ticketCount,
        tokenHash: hashOf(code),
        createdByUserId: userId,
        expires,
      })
      .returning();
    const no = await holdTickets(
      transaction,
      { ticketInvitationId: added!.id, expires },
      musicEventId,
      [
        {
          orderItemId: null,
          offerId,
          quantity: ticketCount,
          discountInCents: 0,
          seatIds,
        },
      ],
    );
    if (no === "seatTaken")
      throw refusal("seatTaken", "Someone else has one of these seats");
    if (no === "stopped")
      throw refusal("concertCancelled", "This concert is cancelled");
    if (no) throw refusal("soldOut", "Not enough tickets left");
    await saveAuditEntry(transaction, {
      userId,
      organizerId,
      action: "TicketInvitation.created",
      subjectId: added!.id,
    });
    return added!;
  });
  const [shown] = await show(db, [invitation]);
  return { invitation: shown!, code };
}

async function withdrawTicketInvitation(
  db: Db,
  caller: Caller,
  readableId: string,
): Promise<TicketInvitation> {
  const notFound = refusal("notFound", "We can't find this link");
  const id = readId("TicketInvitation", readableId);
  if (!id) throw notFound;
  const [own] = await db
    .select()
    .from(ticketInvitation)
    .where(eq(ticketInvitation.id, id));
  if (own?.sharedBy === "customer") {
    const [shown] = await show(db, [await withdrawOwnLink(db, caller, own)]);
    return shown!;
  }
  const userId = await currentDashboardUser(db, caller);
  const closed = await db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(ticketInvitation)
      .where(eq(ticketInvitation.id, id))
      .for("update");
    const { organizerId } = await openConcert(
      transaction,
      userId,
      found?.musicEventId,
      "TicketInvitation.edit",
      notFound,
    );
    if (found!.invitationStatus === "accepted")
      throw refusal("linkUsed", "Someone has used this link already");
    if (found!.invitationStatus !== "open") return found!;
    await closeInvitation(transaction, id, "withdrawn");
    await saveAuditEntry(transaction, {
      userId,
      organizerId,
      action: "TicketInvitation.withdrawn",
      subjectId: id,
    });
    return { ...found!, invitationStatus: "withdrawn" as const };
  });
  const [shown] = await show(db, [closed]);
  return shown!;
}

/** What someone with the link would get now, or undefined when it doesn't work. */
async function findByCode(db: Db, code: string) {
  const [found] = await db
    .select()
    .from(ticketInvitation)
    .where(eq(ticketInvitation.tokenHash, hashOf(code)));
  return found;
}

/** The sale of the concert, when a link of it works now. */
async function findWorkingSale(db: Db, found: Invitation) {
  const sale = await findSale(db, found.musicEventId);
  const concert = sale && (await findConcertState(db, found.musicEventId));
  if (
    !sale ||
    !concert ||
    concert.eventStatus === "cancelled" ||
    hasStarted(concert, await databaseNow(db)) ||
    (await findOrganizerStanding(db, sale.organizerId)).isBlocked ||
    // A removed person can do nothing from that moment (RFC-007, F10).
    !(await findPermissions(db, found.createdByUserId, sale.organizerId))?.has(
      "TicketInvitation.edit",
    )
  )
    return undefined;
  const offer = sale.offers.find((one) => one.id === found.offerId)!;
  return { sale, offer };
}

/** Per ticket. A gift takes off the whole price, and we ask no fee for it. */
function priceFor(
  kind: Invitation["kind"],
  sale: NonNullable<Awaited<ReturnType<typeof findSale>>>,
  musicEventId: string,
  offer: NonNullable<Awaited<ReturnType<typeof findSale>>>["offers"][number],
) {
  if (kind === "gift")
    return {
      priceInCents: offer.priceInCents,
      discountInCents: offer.priceInCents,
      feeInCents: 0,
      totalInCents: 0,
    };
  const { discountInCents, feeInCents, totalInCents } = sale.pricing.ticket(
    { id: musicEventId, isPublished: true },
    offer,
  );
  return {
    priceInCents: offer.priceInCents,
    discountInCents,
    feeInCents,
    totalInCents,
  };
}

/** Gives the UUID of the order. Taking it twice gives the same order. */
async function acceptTicketInvitation(
  db: Db,
  sendSoon: SendSoon,
  customer: { id: string; accountEmail: string | null },
  input: AcceptTicketInvitationInput,
): Promise<string> {
  return db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(ticketInvitation)
      .where(eq(ticketInvitation.tokenHash, hashOf(input.code)))
      .for("update");
    if (!found) throw linkExpired();
    if (found.orderId) {
      const [own] = await transaction
        .select({ id: order.id })
        .from(order)
        .where(and(eq(order.id, found.orderId), isOf(customer.id)));
      if (!own) throw linkExpired();
      return own.id;
    }
    if (!isOpen(found, await databaseNow(transaction))) throw linkExpired();
    const working = await findWorkingSale(transaction, found);
    if (!working) throw linkExpired();
    const isGift = found.kind === "gift";
    if (!isGift && input.email != null)
      throw wrongField("email", "Leave this out: you give it when you pay");
    const email = isGift ? chooseEmail(customer, input.email) : undefined;
    const { sale, offer } = working;
    const each = priceFor(found.kind, sale, found.musicEventId, offer);
    let accountId: string | undefined;
    if (email !== undefined && customer.accountEmail === null) {
      await saveEmail(transaction, customer.id, email);
      accountId = await findKnownAccount(transaction, customer.id, email);
    }
    const [added] = await transaction
      .insert(order)
      .values({
        customerId: customer.id,
        accountId: accountId ?? null,
        organizerId: sale.organizerId,
        musicEventId: found.musicEventId,
        musicEventVersion: sale.version,
        toldMusicEventVersion: sale.version,
        idempotencyKey: `invitation-${found.id}`,
        requestHash: "invitation",
        ticketCount: found.ticketCount,
        totalInCents: each.totalInCents * found.ticketCount,
        priceCurrency: offer.priceCurrency,
      })
      // Only an unpaid order can be in the way: one per person and concert.
      .onConflictDoNothing()
      .returning({ id: order.id });
    if (!added)
      throw refusal(
        "alreadyHolding",
        "You already hold tickets for this concert",
      );
    const [line] = await transaction
      .insert(orderItem)
      .values({
        orderId: added.id,
        offerId: offer.id,
        name: offer.name,
        orderQuantity: found.ticketCount,
        priceInCents: each.priceInCents,
        discountInCents: each.discountInCents,
        feeInCents: each.feeInCents,
      })
      .returning({ id: orderItem.id });
    await takeInvitationHold(transaction, found.id, {
      orderId: added.id,
      atLeastTenMinutes: !isGift,
      orderItemId: line!.id,
      discountInCents: each.discountInCents,
    });
    await transaction
      .update(ticketInvitation)
      .set({ invitationStatus: "accepted", orderId: added.id })
      .where(eq(ticketInvitation.id, found.id));
    // No payment and no income: the tickets exist at once.
    if (
      isGift &&
      !(await completeOrder(transaction, sendSoon, {
        id: added.id,
        customerId: customer.id,
      }))
    )
      throw new Error("A link without its hold");
    return added.id;
  });
}

/** A link of a customer, to who has it: the price that they paid, and nothing about them. */
async function linkedTicket(db: Db, found: Invitation) {
  const working = await findWorkingTicket(db, found);
  if (!working) return null;
  const [musicEvent] = await findMusicEvents(db, [found.musicEventId]);
  const [{ offerName, seats }] = (await show(db, [found])) as [
    TicketInvitation,
  ];
  return {
    musicEvent: musicEvent!,
    offerName,
    kind: found.kind,
    ticketCount: found.ticketCount,
    seats,
    totalInCents: working.totalInCents,
    total: price(working.totalInCents),
    priceCurrency: working.own.priceCurrency,
    expires: found.expires,
  };
}

export function invitationQueries(
  db: Db,
): Pick<QueryResolvers, "linkedTicketInvitation"> {
  return {
    // Needs no session. Null for every link that doesn't work, whatever the reason.
    async linkedTicketInvitation(_parent, { code }) {
      const found = await findByCode(db, code);
      if (!found || !isOpen(found, await databaseNow(db))) return null;
      if (found.sharedBy === "customer") return linkedTicket(db, found);
      const working = await findWorkingSale(db, found);
      if (!working) return null;
      const [musicEvent] = await findMusicEvents(db, [found.musicEventId]);
      const [{ offerName, seats }] = (await show(db, [found])) as [
        TicketInvitation,
      ];
      const { totalInCents } = priceFor(
        found.kind,
        working.sale,
        found.musicEventId,
        working.offer,
      );
      const total = totalInCents * found.ticketCount;
      // Named one by one: the label and who made it stay with the organiser.
      return {
        musicEvent: musicEvent!,
        offerName,
        kind: found.kind,
        ticketCount: found.ticketCount,
        seats,
        totalInCents: total,
        total: price(total),
        priceCurrency: working.offer.priceCurrency,
        expires: found.expires,
      };
    },
  };
}

export function invitationChanges(
  db: Db,
  sendSoon: SendSoon,
): Pick<
  MutationResolvers,
  | "setSharedTicketLimit"
  | "shareOffer"
  | "shareTicket"
  | "withdrawTicketInvitation"
  | "acceptTicketInvitation"
> {
  return {
    async setSharedTicketLimit(_parent, { input }, caller) {
      const userId = await currentDashboardUser(db, caller);
      const { musicEventId, organizerId } = await setSharedTicketLimit(
        db,
        userId,
        input,
      );
      const permissions = await findPermissions(db, userId, organizerId);
      const [concert] = await findOrganizerConcerts(
        db,
        [musicEventId],
        permissions!,
        userId,
      );
      return concert!;
    },
    shareOffer: (_parent, { input }, caller) => shareOffer(db, caller, input),
    async shareTicket(_parent, { input }, caller) {
      const { invitation, code } = await shareTicket(db, caller, input);
      const [shown] = await show(db, [invitation]);
      return { invitation: shown!, code };
    },
    withdrawTicketInvitation: (_parent, { input }, caller) =>
      withdrawTicketInvitation(db, caller, input.ticketInvitationId),
    async acceptTicketInvitation(_parent, { input }, caller) {
      const customer = await currentCustomer(db, caller);
      const link = await findByCode(db, input.code);
      const id =
        link?.sharedBy === "customer"
          ? await acceptOwnLink(db, sendSoon, customer, link, input)
          : await acceptTicketInvitation(db, sendSoon, customer, input);
      const [found] = await findOrders(db, customer.id, {
        where: hasId(id),
        limit: 1,
      });
      return found as Order;
    },
  };
}

/** The links of a concert: only for who may share its tickets. */
export const invitationFields = (
  db: Db,
): Pick<OrganizerMusicEventResolvers, "sharing"> => ({
  async sharing(concert, _input, caller) {
    const userId = await currentDashboardUser(db, caller);
    const permissions = await findPermissions(db, userId, concert.organizer.id);
    if (
      !permissions?.has("TicketInvitation.edit") ||
      (await isBarredAsShared(db, userId, "TicketInvitation.edit")) ||
      !(await findDashboardConcert(db, concert.id))
    )
      return null;
    const [limit] = await db
      .select()
      .from(sharedTicketLimit)
      .where(eq(sharedTicketLimit.musicEventId, concert.id));
    const rows = await db
      .select()
      .from(ticketInvitation)
      .where(ofOrganizer(concert.id))
      .orderBy(desc(ticketInvitation.id))
      .limit(100);
    return {
      ticketLimit: limit?.ticketLimit ?? 0,
      ticketsShared: await countShared(db, concert.id),
      invitations: await show(db, rows),
    };
  },
});

/** Only for the customer who shares the ticket: everyone else gets null, or no. */
export const ticketFields = (
  db: Db,
): Pick<TicketResolvers, "invitation" | "isShareable"> => ({
  async isShareable(ticket, _input, caller) {
    const customer = await findCustomer(db, caller);
    return !!customer && isShareable(db, customer, ticket.id);
  },
  async invitation(ticket, _input, caller) {
    const customer = await findCustomer(db, caller);
    if (!customer) return null;
    const [found] = await findLinks(db, [ticket.id]);
    // By the order, not by who made it: a guest may have an account by now.
    if (!found || !(await isOwnTicket(db, customer, ticket.id))) return null;
    const [shown] = await show(db, [found.link]);
    // A link past its time is no link any more.
    return shown!.invitationStatus === "expired" ? null : shown!;
  },
});

async function isOwnTicket(db: Db, customerId: string, ticketId: string) {
  const [place] = await findTicketPlaces(db, [ticketId]);
  const [own] = await db
    .select({ id: order.id })
    .from(order)
    .where(and(eq(order.id, place!.orderId), isOf(customerId)));
  return !!own;
}
