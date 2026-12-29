import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Db } from "../../database.ts";
import { writeId } from "../../ids.ts";
import {
  reservation,
  reservationItem,
  seatAllocation,
  stock,
  stockPool,
  ticket,
} from "./tables.ts";

interface Change {
  stockId: string;
  stockPoolId: string;
  quantity: number;
}

/** An order, for 10 minutes. Or a link of a ticket, until it ends. */
export type HoldFor =
  { orderId: string } | { ticketInvitationId: string; expires: Date };

/**
 * Holds tickets and the chosen seats. When it says why it can't,
 * the caller must roll back its transaction. The order or the link must be saved or locked
 * before this (ADR-003).
 */
export async function holdTickets(
  db: Db,
  owner: HoldFor,
  musicEventId: string,
  items: {
    orderItemId: string | null;
    offerId: string;
    quantity: number;
    seatIds: string[];
    discountInCents: number;
  }[],
): Promise<"soldOut" | "seatTaken" | "stopped" | undefined> {
  const rows = await db
    .select()
    .from(stock)
    .where(
      inArray(
        stock.offerId,
        items.map((item) => item.offerId),
      ),
    );
  const changes = items.map((item) => {
    const row = rows.find((one) => one.offerId === item.offerId);
    // No foreign key crosses a module, so a missing counter shows here.
    if (!row) throw new Error(`${writeId("Offer", item.offerId)} has no stock`);
    return { ...item, stockId: row.id, stockPoolId: row.stockPoolId };
  });
  const [held] = await db
    .insert(reservation)
    // By the database's clock (conventions, time).
    .values(
      "orderId" in owner
        ? { ...owner, expires: sql`now() + interval '10 minutes'` }
        : owner,
    )
    .returning({ id: reservation.id });
  const lines = await db
    .insert(reservationItem)
    .values(
      changes.map(({ stockId, orderItemId, quantity, discountInCents }) => ({
        discountInCents,
        reservationId: held!.id,
        stockId,
        orderItemId,
        quantity,
      })),
    )
    .returning({
      id: reservationItem.id,
      stockId: reservationItem.stockId,
    });
  // Before the counters, and all in the order of the seat IDs: so two purchases can't wait
  // for each other forever (RFC-006, section 7).
  const seats = changes
    .flatMap(({ stockId, seatIds }) => {
      // Each ticket type is once in a purchase, so its counter names the line.
      const line = lines.find((one) => one.stockId === stockId)!;
      return seatIds.toSorted().map((seatId, index) => ({
        musicEventId,
        seatId,
        reservationItemId: line.id,
        position: index + 1,
      }));
    })
    .toSorted((a, b) => (a.seatId < b.seatId ? -1 : 1));
  if (seats.length > 0) {
    const taken = await db
      .insert(seatAllocation)
      .values(seats)
      // Someone else's seat: the database waits for their purchase, and then skips ours.
      .onConflictDoNothing()
      .returning({ id: seatAllocation.id });
    if (taken.length < seats.length) return "seatTaken";
  }
  if (await changeCounters(db, changes, -1)) return undefined;
  // The concert was cancelled just now, or there is not enough left.
  const stopped = await db
    .select({ id: stock.id })
    .from(stock)
    .where(
      and(
        inArray(
          stock.id,
          changes.map((change) => change.stockId),
        ),
        eq(stock.stockStatus, "stopped"),
      ),
    );
  return stopped.length > 0 ? "stopped" : "soldOut";
}

/** The line of the order: only for a hold that has an order. */
const ofOrder = sql<string>`${reservationItem.orderItemId}`;

/** Turns a hold into tickets, once. False when the tickets aren't held any more. */
export async function confirmHold(db: Db, orderId: string): Promise<boolean> {
  const [confirmed] = await db
    .update(reservation)
    .set({ reservationStatus: "confirmed", dateEnded: sql`now()` })
    .where(
      and(
        eq(reservation.orderId, orderId),
        // The status decides, not the clock (ADR-004).
        eq(reservation.reservationStatus, "hold"),
      ),
    )
    .returning({ id: reservation.id });
  if (!confirmed) return false;
  const items = await db
    .select({ id: reservationItem.id, quantity: reservationItem.quantity })
    .from(reservationItem)
    .where(eq(reservationItem.reservationId, confirmed.id));
  await db.insert(ticket).values(
    items.flatMap((item) =>
      Array.from({ length: item.quantity }, (_, index) => ({
        reservationItemId: item.id,
        position: index + 1,
      })),
    ),
  );
  return true;
}

/** The tickets of these orders, each with the line of the order that it belongs to. */
export const findTickets = (db: Db, orderIds: string[]) =>
  db
    .select({
      id: ticket.id,
      orderItemId: ofOrder,
      position: ticket.position,
      ticketStatus: ticket.ticketStatus,
    })
    .from(ticket)
    .innerJoin(
      reservationItem,
      eq(ticket.reservationItemId, reservationItem.id),
    )
    .innerJoin(reservation, eq(reservationItem.reservationId, reservation.id))
    .where(inArray(reservation.orderId, orderIds))
    .orderBy(asc(ticket.position));

/** Gives the tickets back, once. False when they aren't held any more. */
export const releaseHold = (
  db: Db,
  orderId: string,
  { ifLateForMinutes }: { ifLateForMinutes?: number } = {},
): Promise<boolean> =>
  release(
    db,
    and(
      eq(reservation.orderId, orderId),
      ifLateForMinutes === undefined ? undefined : isLate(ifLateForMinutes),
    ),
  );

/** The same for a link that nobody took. */
export const releaseInvitationHold = (
  db: Db,
  ticketInvitationId: string,
): Promise<boolean> =>
  release(
    db,
    and(
      eq(reservation.ticketInvitationId, ticketInvitationId),
      isNull(reservation.orderId),
    ),
  );

async function release(db: Db, which: SQL | undefined): Promise<boolean> {
  const [released] = await db
    .update(reservation)
    .set({ reservationStatus: "released", dateEnded: sql`now()` })
    .where(and(which, eq(reservation.reservationStatus, "hold")))
    .returning({ id: reservation.id, isTransfer: reservation.isTransfer });
  if (!released) return false;
  // Nothing was taken from the counters or the seats.
  if (released.isTransfer) return true;
  const items = await db
    .select({
      id: reservationItem.id,
      stockId: reservationItem.stockId,
      stockPoolId: stock.stockPoolId,
      quantity: reservationItem.quantity,
    })
    .from(reservationItem)
    .innerJoin(stock, eq(reservationItem.stockId, stock.id))
    .where(eq(reservationItem.reservationId, released.id));
  await db
    .update(seatAllocation)
    .set({ dateReleased: sql`now()` })
    .where(
      inArray(
        seatAllocation.reservationItemId,
        items.map((item) => item.id),
      ),
    );
  if (!(await changeCounters(db, items, 1)))
    throw new Error(`The counters of reservation ${released.id} are wrong`);
  return true;
}

/** The seats of each line of these orders, also of orders that are closed. */
export const findSeatAllocations = (db: Db, orderIds: string[]) =>
  db
    .select({
      orderItemId: ofOrder,
      position: seatAllocation.position,
      seatId: seatAllocation.seatId,
    })
    .from(seatAllocation)
    .innerJoin(
      reservationItem,
      eq(seatAllocation.reservationItemId, reservationItem.id),
    )
    .innerJoin(reservation, eq(reservationItem.reservationId, reservation.id))
    .where(inArray(reservation.orderId, orderIds))
    .orderBy(asc(seatAllocation.position));

/** Which of these seats of a concert someone holds or has. */
export async function findTakenSeats(
  db: Db,
  musicEventId: string,
  seatIds: string[],
): Promise<string[]> {
  const rows = await db
    .select({ seatId: seatAllocation.seatId })
    .from(seatAllocation)
    .where(
      and(
        eq(seatAllocation.musicEventId, musicEventId),
        inArray(seatAllocation.seatId, seatIds),
        isNull(seatAllocation.dateReleased),
      ),
    )
    .orderBy(asc(seatAllocation.seatId));
  return rows.map((row) => row.seatId);
}

const isLate = (forMinutes = 0) =>
  lte(reservation.expires, sql`now() - make_interval(mins => ${forMinutes})`);

/** The orders whose tickets are still held after their time, the oldest first. */
export async function findLateHolds(db: Db): Promise<string[]> {
  const rows = await db
    .select({ orderId: sql<string>`${reservation.orderId}` })
    .from(reservation)
    // A link without an order has its own job.
    .where(
      and(
        eq(reservation.reservationStatus, "hold"),
        isNotNull(reservation.orderId),
        isLate(),
      ),
    )
    .orderBy(asc(reservation.expires));
  return rows.map((row) => row.orderId);
}

/** Until when the tickets of each order are held, and whether that has passed. */
export async function findHoldEnds(db: Db, orderIds: string[]) {
  const rows = await db
    .select({
      orderId: sql<string>`${reservation.orderId}`,
      expires: reservation.expires,
      isLate: sql<boolean>`${isLate()}`,
    })
    .from(reservation)
    .where(inArray(reservation.orderId, orderIds));
  return new Map(rows.map((row) => [row.orderId, row]));
}

/**
 * Lowers (-1) or raises (1) the counters: first those of the ticket types and then those of
 * the shared places, each in the order of their IDs. Otherwise two purchases could wait for
 * each other forever (ADR-003). False when a counter can't change that far, or a ticket type
 * that is stopped would be lowered.
 */
async function changeCounters(
  db: Db,
  changes: Change[],
  direction: 1 | -1,
): Promise<boolean> {
  const perStock = totals(changes, (change) => change.stockId);
  const perPool = totals(changes, (change) => change.stockPoolId);
  for (const [table, amounts] of [
    [stock, perStock],
    [stockPool, perPool],
  ] as const) {
    for (const [id, quantity] of amounts) {
      const changed = await db
        .update(table)
        .set({ available: sql`${table.available} + ${direction * quantity}` })
        .where(
          and(
            eq(table.id, id),
            gte(table.available, direction === -1 ? quantity : 0),
            // In the same statement that takes the row: so no hold slips past a cancellation.
            direction === -1 && table === stock
              ? eq(stock.stockStatus, "open")
              : undefined,
          ),
        )
        .returning({ id: table.id });
      if (changed.length === 0) return false;
    }
  }
  return true;
}

function totals(changes: Change[], key: (change: Change) => string) {
  const found = new Map<string, number>();
  for (const change of changes)
    found.set(key(change), (found.get(key(change)) ?? 0) + change.quantity);
  return [...found].toSorted(([a], [b]) => (a < b ? -1 : 1));
}

/** No new hold for this concert, for good. In the order of the IDs, like the counters. */
export async function stopSales(db: Db, musicEventId: string): Promise<void> {
  const rows = await db
    .select({ id: stock.id })
    .from(stock)
    .where(eq(stock.musicEventId, musicEventId));
  for (const { id } of rows.toSorted((a, b) => (a.id < b.id ? -1 : 1)))
    await db
      .update(stock)
      .set({ stockStatus: "stopped" })
      .where(eq(stock.id, id));
}

/**
 * Ends these tickets of one order: their seats and places are free again. The caller holds the
 * lock on the order. Gives the line of the order of each ticket.
 */
export async function returnTickets(
  db: Db,
  ticketIds: string[],
): Promise<{ ticketId: string; orderItemId: string }[]> {
  const returned = await db
    .update(ticket)
    .set({ ticketStatus: "cancelled", dateCancelled: sql`now()` })
    .where(and(inArray(ticket.id, ticketIds), eq(ticket.ticketStatus, "valid")))
    .returning({
      id: ticket.id,
      reservationItemId: ticket.reservationItemId,
      position: ticket.position,
    });
  // Otherwise money or a place would come back twice.
  if (returned.length !== ticketIds.length)
    throw new Error("A ticket to return isn't valid");
  for (const one of returned)
    await db
      .update(seatAllocation)
      .set({ dateReleased: sql`now()` })
      .where(
        and(
          eq(seatAllocation.reservationItemId, one.reservationItemId),
          eq(seatAllocation.position, one.position),
          isNull(seatAllocation.dateReleased),
        ),
      );
  const lines = await db
    .select({
      id: reservationItem.id,
      orderItemId: ofOrder,
      stockId: reservationItem.stockId,
      stockPoolId: stock.stockPoolId,
    })
    .from(reservationItem)
    .innerJoin(stock, eq(reservationItem.stockId, stock.id))
    .where(
      inArray(
        reservationItem.id,
        returned.map((one) => one.reservationItemId),
      ),
    );
  const changes = returned.map((one) => ({
    ...lines.find((line) => line.id === one.reservationItemId)!,
    ticketId: one.id,
    quantity: 1,
  }));
  if (!(await changeCounters(db, changes, 1)))
    throw new Error("The counters of a returned ticket are wrong");
  return changes.map(({ ticketId, orderItemId }) => ({
    ticketId,
    orderItemId,
  }));
}

/** The links that still hold tickets after their time. */
export async function findLateInvitationHolds(db: Db): Promise<string[]> {
  const rows = await db
    .select({ id: sql<string>`${reservation.ticketInvitationId}` })
    .from(reservation)
    .where(
      and(
        eq(reservation.reservationStatus, "hold"),
        isNull(reservation.orderId),
        isLate(),
      ),
    )
    .orderBy(asc(reservation.expires));
  return rows.map((row) => row.id);
}

/** Gives the hold of a link to the order of who takes it. No counter or seat changes. */
export async function takeInvitationHold(
  db: Db,
  ticketInvitationId: string,
  taken: {
    orderId: string;
    /** For an order that still has to be paid: at least 10 more minutes. */
    atLeastTenMinutes: boolean;
    orderItemId: string;
    discountInCents: number;
  },
): Promise<void> {
  const [found] = await db
    .update(reservation)
    .set({
      orderId: taken.orderId,
      ...(taken.atLeastTenMinutes && {
        expires: sql`greatest(${reservation.expires}, now() + interval '10 minutes')`,
      }),
    })
    .where(
      and(
        eq(reservation.ticketInvitationId, ticketInvitationId),
        eq(reservation.reservationStatus, "hold"),
        isNull(reservation.orderId),
      ),
    )
    .returning({ id: reservation.id });
  if (!found) throw new Error("A link without its hold");
  // A link has one ticket type.
  await db
    .update(reservationItem)
    .set({
      orderItemId: taken.orderItemId,
      discountInCents: taken.discountInCents,
    })
    .where(eq(reservationItem.reservationId, found.id));
}

/**
 * How many tickets these links hold, or became valid tickets. Nothing for tickets that went
 * back.
 */
export async function countInvitationTickets(
  db: Db,
  ticketInvitationIds: string[],
): Promise<Map<string, number>> {
  const rows = await db
    .select({
      id: sql<string>`${reservation.ticketInvitationId}`,
      tickets: sql<number>`sum(case ${reservation.reservationStatus}
        when 'hold' then ${reservationItem.quantity}
        when 'confirmed' then (select count(*) from ${ticket}
          where ${ticket.reservationItemId} = ${reservationItem.id}
            and ${ticket.ticketStatus} = 'valid')
        else 0 end)::int`,
    })
    .from(reservation)
    .innerJoin(
      reservationItem,
      eq(reservationItem.reservationId, reservation.id),
    )
    .where(inArray(reservation.ticketInvitationId, ticketInvitationIds))
    .groupBy(reservation.ticketInvitationId);
  return new Map(rows.map((row) => [row.id, row.tickets]));
}

/** The seats that these links chose, also of links that ended. */
export const findInvitationSeats = (db: Db, ticketInvitationIds: string[]) =>
  db
    .select({
      ticketInvitationId: sql<string>`${reservation.ticketInvitationId}`,
      seatId: seatAllocation.seatId,
    })
    .from(seatAllocation)
    .innerJoin(
      reservationItem,
      eq(seatAllocation.reservationItemId, reservationItem.id),
    )
    .innerJoin(reservation, eq(reservationItem.reservationId, reservation.id))
    .where(inArray(reservation.ticketInvitationId, ticketInvitationIds))
    .orderBy(asc(seatAllocation.position));

/** Where these tickets are: their order, ticket type and seat, if they have one. */
export const findTicketPlaces = (db: Db, ticketIds: string[]) =>
  db
    .select({
      ticketId: ticket.id,
      ticketStatus: ticket.ticketStatus,
      orderId: sql<string>`${reservation.orderId}`,
      orderItemId: ofOrder,
      offerId: stock.offerId,
      stockId: reservationItem.stockId,
      seatId: seatAllocation.seatId,
    })
    .from(ticket)
    .innerJoin(
      reservationItem,
      eq(ticket.reservationItemId, reservationItem.id),
    )
    .innerJoin(reservation, eq(reservationItem.reservationId, reservation.id))
    .innerJoin(stock, eq(reservationItem.stockId, stock.id))
    .leftJoin(
      seatAllocation,
      and(
        eq(seatAllocation.reservationItemId, ticket.reservationItemId),
        eq(seatAllocation.position, ticket.position),
        isNull(seatAllocation.dateReleased),
      ),
    )
    .where(inArray(ticket.id, ticketIds));

/** For an order that takes over one ticket: 10 minutes to pay, and no counter changes. */
export async function holdTransfer(
  db: Db,
  taken: {
    orderId: string;
    ticketInvitationId: string;
    orderItemId: string;
    stockId: string;
    discountInCents: number;
  },
): Promise<void> {
  const { orderId, ticketInvitationId, ...line } = taken;
  const [held] = await db
    .insert(reservation)
    .values({
      orderId,
      ticketInvitationId,
      isTransfer: true,
      expires: sql`now() + interval '10 minutes'`,
    })
    .returning({ id: reservation.id });
  await db
    .insert(reservationItem)
    .values({ ...line, reservationId: held!.id, quantity: 1 });
}

/**
 * After the new ticket is made: the old one is shared, and its seat goes to the new one. The
 * caller holds the lock on both orders.
 */
export async function moveTicket(
  db: Db,
  ticketId: string,
  toOrderId: string,
): Promise<void> {
  const [old] = await db
    .update(ticket)
    .set({ ticketStatus: "shared" })
    .where(and(eq(ticket.id, ticketId), eq(ticket.ticketStatus, "valid")))
    .returning({
      reservationItemId: ticket.reservationItemId,
      position: ticket.position,
    });
  if (!old) throw new Error("A ticket to share isn't valid");
  const [seat] = await db
    .update(seatAllocation)
    .set({ dateReleased: sql`now()` })
    .where(
      and(
        eq(seatAllocation.reservationItemId, old.reservationItemId),
        eq(seatAllocation.position, old.position),
        isNull(seatAllocation.dateReleased),
      ),
    )
    .returning({
      musicEventId: seatAllocation.musicEventId,
      seatId: seatAllocation.seatId,
    });
  if (!seat) return;
  const [line] = await db
    .select({ id: reservationItem.id })
    .from(reservationItem)
    .innerJoin(reservation, eq(reservationItem.reservationId, reservation.id))
    .where(eq(reservation.orderId, toOrderId));
  await db
    .insert(seatAllocation)
    .values({ ...seat, reservationItemId: line!.id, position: 1 });
}
