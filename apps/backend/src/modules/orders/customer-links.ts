// Links that give one ticket of a customer to a friend (RFC-007, section 11).
import { and, eq, inArray } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  AcceptTicketInvitationInput,
  ShareTicketInput,
} from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import {
  databaseNow,
  findConcertState,
  findSale,
  hasStarted,
} from "../catalog/index.ts";
import {
  currentCustomer,
  findKnownAccount,
  findOrganizerStanding,
  hashOf,
  newSecret,
  saveEmail,
} from "../identity/index.ts";
import { findTicketPlaces, holdTransfer } from "../inventory/index.ts";
import type { SendSoon } from "../notifications/index.ts";
import { chooseEmail } from "./accounts.ts";
import { checkNotBlocked } from "./discount-codes.ts";
import { completeOrder } from "./finish.ts";
import { closeInvitation } from "./invitation-jobs.ts";
import { checkLabel, isOpen, linkDays, linkExpired } from "./link-rules.ts";
import { isOf } from "./queries.ts";
import {
  order,
  orderItem,
  refundRequest,
  refundRequestItem,
  ticketInvitation,
} from "./tables.ts";
import { findLinks } from "./transfers.ts";

const day = 86_400_000;
type Invitation = typeof ticketInvitation.$inferSelect;

const notShareable = () =>
  refusal("notShareable", "You can't share this ticket now");

/** The ticket with its order, locked, when it belongs to this customer. */
async function lockOwnTicket(db: Db, customerId: string, ticketId: string) {
  const [place] = await findTicketPlaces(db, [ticketId]);
  if (!place) return undefined;
  const [own] = await db
    .select()
    .from(order)
    .where(and(eq(order.id, place.orderId), isOf(customerId)))
    .for("update");
  if (!own) return undefined;
  // Read again: it may have changed while we waited for the lock.
  const [now] = await findTicketPlaces(db, [ticketId]);
  return { place: now!, own };
}

type Own = NonNullable<Awaited<ReturnType<typeof lockOwnTicket>>>;

/** What shareTicket asks about a ticket and its concert, besides whose it is. */
async function canGoToFriend(
  db: Db,
  { place, own }: Own,
  concert: NonNullable<Awaited<ReturnType<typeof findConcertState>>>,
  now: Date,
): Promise<boolean> {
  if (
    own.orderStatus !== "paid" ||
    place.ticketStatus !== "valid" ||
    concert.eventStatus === "cancelled" ||
    hasStarted(concert, now)
  )
    return false;
  const [cameByLink] = await db
    .select({ id: ticketInvitation.id })
    .from(ticketInvitation)
    .where(eq(ticketInvitation.orderId, own.id));
  if (cameByLink) return false;
  const links = await findLinks(db, [place.ticketId]);
  if (
    links.some(
      ({ link, friendStatus }) =>
        friendStatus === "paymentDue" || isOpen(link, now),
    )
  )
    return false;
  const [waiting] = await db
    .select({ id: refundRequest.id })
    .from(refundRequest)
    .innerJoin(
      refundRequestItem,
      eq(refundRequestItem.refundRequestId, refundRequest.id),
    )
    .where(
      and(
        eq(refundRequestItem.ticketId, place.ticketId),
        inArray(refundRequest.requestStatus, ["open", "inReview"]),
      ),
    );
  return !waiting;
}

/** Whether shareTicket would say yes now. No for everyone but the customer. */
export async function isShareable(
  db: Db,
  customerId: string,
  ticketId: string,
): Promise<boolean> {
  const [place] = await findTicketPlaces(db, [ticketId]);
  if (!place) return false;
  const [own] = await db
    .select()
    .from(order)
    .where(and(eq(order.id, place.orderId), isOf(customerId)));
  if (!own || (await findOrganizerStanding(db, own.organizerId)).isBlocked)
    return false;
  const concert = await findConcertState(db, own.musicEventId);
  return (
    !!concert &&
    canGoToFriend(db, { place, own }, concert, await databaseNow(db))
  );
}

export async function shareTicket(
  db: Db,
  caller: Caller,
  input: ShareTicketInput,
): Promise<{ invitation: Invitation; code: string }> {
  const customer = await currentCustomer(db, caller);
  const notFound = refusal("notFound", "We can't find this ticket");
  const ticketId = readId("Ticket", input.ticketId);
  if (!ticketId) throw notFound;
  const label = checkLabel(input.label);
  const code = newSecret();
  const invitation = await db.transaction(async (transaction) => {
    const found = await lockOwnTicket(transaction, customer.id, ticketId);
    if (!found) throw notFound;
    const { place, own } = found;
    await checkNotBlocked(transaction, own.organizerId);
    const concert = await findConcertState(transaction, own.musicEventId);
    const now = await databaseNow(transaction);
    if (!concert || !(await canGoToFriend(transaction, found, concert, now)))
      throw notShareable();
    // Past its time, and the job hasn't been there yet.
    for (const { link } of await findLinks(transaction, [ticketId]))
      if (link.invitationStatus === "open")
        await closeInvitation(transaction, link.id, "expired");
    const week = now.getTime() + linkDays * day;
    const [added] = await transaction
      .insert(ticketInvitation)
      .values({
        sharedBy: "customer",
        kind: input.kind,
        musicEventId: own.musicEventId,
        offerId: place.offerId,
        ticketId,
        label,
        ticketCount: 1,
        tokenHash: hashOf(code),
        createdByUserId: customer.id,
        // A postponed concert has no date to stop at.
        expires: new Date(
          concert.eventStatus === "postponed"
            ? week
            : Math.min(week, concert.startDate.getTime()),
        ),
      })
      .returning();
    return added!;
  });
  return { invitation, code };
}

/** For the customer who shared it. */
export async function withdrawOwnLink(
  db: Db,
  caller: Caller,
  found: Invitation,
): Promise<Invitation> {
  const customer = await currentCustomer(db, caller);
  return db.transaction(async (transaction) => {
    if (!(await lockOwnTicket(transaction, customer.id, found.ticketId!)))
      throw refusal("notFound", "We can't find this link");
    const [link] = await transaction
      .select()
      .from(ticketInvitation)
      .where(eq(ticketInvitation.id, found.id))
      .for("update");
    if (link!.invitationStatus === "accepted")
      throw refusal("linkUsed", "Someone has used this link already");
    if (link!.invitationStatus !== "open") return link!;
    await closeInvitation(transaction, link!.id, "withdrawn");
    return { ...link!, invitationStatus: "withdrawn" as const };
  });
}

/** What a friend would get now: the line that was paid for. Undefined when the link is dead. */
export async function findWorkingTicket(db: Db, found: Invitation) {
  const [place] = await findTicketPlaces(db, [found.ticketId!]);
  const [own] = await db
    .select()
    .from(order)
    .where(eq(order.id, place!.orderId));
  const sale = await findSale(db, found.musicEventId);
  const concert = sale && (await findConcertState(db, found.musicEventId));
  if (
    !sale ||
    !concert ||
    concert.eventStatus === "cancelled" ||
    hasStarted(concert, await databaseNow(db)) ||
    (await findOrganizerStanding(db, sale.organizerId)).isBlocked ||
    own!.orderStatus !== "paid" ||
    place!.ticketStatus !== "valid"
  )
    return undefined;
  const [line] = await db
    .select()
    .from(orderItem)
    .where(eq(orderItem.id, place!.orderItemId));
  return {
    sale,
    own: own!,
    place: place!,
    line: line!,
    /** What the friend pays. */
    totalInCents:
      found.kind === "gift"
        ? 0
        : line!.priceInCents - line!.discountInCents + line!.feeInCents,
  };
}

/** Gives the UUID of the order of the friend. Taking it twice gives the same order. */
export async function acceptOwnLink(
  db: Db,
  sendSoon: SendSoon,
  customer: { id: string; accountEmail: string | null },
  invitation: Invitation,
  input: AcceptTicketInvitationInput,
): Promise<string> {
  return db.transaction(async (transaction) => {
    // The order of the customer first, and then the link (section 11).
    const [place] = await findTicketPlaces(transaction, [invitation.ticketId!]);
    await transaction
      .select({ id: order.id })
      .from(order)
      .where(eq(order.id, place!.orderId))
      .for("update");
    const [found] = await transaction
      .select()
      .from(ticketInvitation)
      .where(eq(ticketInvitation.id, invitation.id))
      .for("update");
    if (found!.orderId) {
      const [taken] = await transaction
        .select({ id: order.id })
        .from(order)
        .where(and(eq(order.id, found!.orderId), isOf(customer.id)));
      if (!taken) throw linkExpired();
      return taken.id;
    }
    if (!isOpen(found!, await databaseNow(transaction))) throw linkExpired();
    const working = await findWorkingTicket(transaction, found!);
    if (!working) throw linkExpired();
    const { sale, own, line, totalInCents } = working;
    if (own.customerId === customer.id || own.accountId === customer.id)
      throw refusal("notShareable", "This is your own ticket");
    const isGift = found!.kind === "gift";
    if (!isGift && input.email != null)
      throw refusal(
        "invalidInput",
        "Leave the address out: you give it when you pay",
      );
    let accountId: string | undefined;
    if (isGift) {
      const email = chooseEmail(customer, input.email);
      if (customer.accountEmail === null) {
        await saveEmail(transaction, customer.id, email);
        accountId = await findKnownAccount(transaction, customer.id, email);
      }
    }
    const [added] = await transaction
      .insert(order)
      .values({
        customerId: customer.id,
        accountId: accountId ?? null,
        organizerId: own.organizerId,
        musicEventId: own.musicEventId,
        // With a gift comes the right to return it after a move that nobody used yet.
        musicEventVersion: isGift ? own.musicEventVersion : sale.version,
        toldMusicEventVersion: sale.version,
        idempotencyKey: `invitation-${found!.id}`,
        requestHash: "invitation",
        ticketCount: 1,
        totalInCents,
        priceCurrency: own.priceCurrency,
      })
      // Only an unpaid order can be in the way: one per person and concert.
      .onConflictDoNothing()
      .returning({ id: order.id });
    if (!added)
      throw refusal(
        "alreadyHolding",
        "You already hold tickets for this concert",
      );
    const [copy] = await transaction
      .insert(orderItem)
      .values({
        orderId: added.id,
        offerId: line.offerId,
        name: line.name,
        orderQuantity: 1,
        priceInCents: line.priceInCents,
        discountInCents: isGift ? line.priceInCents : line.discountInCents,
        feeInCents: isGift ? 0 : line.feeInCents,
      })
      .returning({ id: orderItem.id });
    await holdTransfer(transaction, {
      orderId: added.id,
      ticketInvitationId: found!.id,
      orderItemId: copy!.id,
      stockId: working.place.stockId,
      // What lowers the income of the organiser stays as it was.
      discountInCents: line.discountInCents,
    });
    await transaction
      .update(ticketInvitation)
      .set({ invitationStatus: "accepted", orderId: added.id })
      .where(eq(ticketInvitation.id, found!.id));
    if (
      isGift &&
      !(await completeOrder(transaction, sendSoon, {
        id: added.id,
        customerId: customer.id,
      }))
    )
      throw linkExpired();
    return added.id;
  });
}
