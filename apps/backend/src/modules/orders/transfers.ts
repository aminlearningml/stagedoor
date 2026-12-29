// What it means that a ticket came from a customer through a link (RFC-007, section 11).
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { findTicketPlaces, findTickets } from "../inventory/index.ts";
import { order, ticketInvitation } from "./tables.ts";

const ofCustomers = eq(ticketInvitation.sharedBy, "customer");

/** For the order of a friend: the link, and where the ticket came from. */
export async function findSource(db: Db, orderId: string) {
  const [link] = await db
    .select({
      id: ticketInvitation.id,
      ticketId: ticketInvitation.ticketId,
    })
    .from(ticketInvitation)
    .where(and(eq(ticketInvitation.orderId, orderId), ofCustomers));
  if (!link) return undefined;
  const [place] = await findTicketPlaces(db, [link.ticketId!]);
  return { invitationId: link.id, ...place! };
}

/** The newest link of each of these tickets that waits, is being paid or was used. */
export async function findLinks(db: Db, ticketIds: string[]) {
  const rows = await db
    .select({ link: ticketInvitation, friendStatus: order.orderStatus })
    .from(ticketInvitation)
    .leftJoin(order, eq(ticketInvitation.orderId, order.id))
    .where(and(inArray(ticketInvitation.ticketId, ticketIds), ofCustomers))
    .orderBy(desc(ticketInvitation.id));
  return rows.filter(
    ({ link, friendStatus }) =>
      link.invitationStatus === "open" ||
      friendStatus === "paymentDue" ||
      friendStatus === "paid",
  );
}

/**
 * Whether an order still has something to do with its concert: a valid ticket, or one that
 * went to a friend and is still valid (`onlyGifts`: and was paid by this order alone).
 */
export async function hasTickets(
  db: Db,
  orderId: string,
  { onlyGifts }: { onlyGifts: boolean },
): Promise<boolean> {
  const own = await findTickets(db, [orderId]);
  if (own.some((one) => one.ticketStatus === "valid")) return true;
  const shared = own.filter((one) => one.ticketStatus === "shared");
  if (shared.length === 0) return false;
  const friends = await db
    .select({ orderId: order.id, totalInCents: order.totalInCents })
    .from(ticketInvitation)
    .innerJoin(order, eq(ticketInvitation.orderId, order.id))
    .where(
      and(
        inArray(
          ticketInvitation.ticketId,
          shared.map((one) => one.id),
        ),
        ofCustomers,
      ),
    );
  for (const friend of friends) {
    if (onlyGifts && friend.totalInCents > 0) continue;
    const tickets = await findTickets(db, [friend.orderId]);
    if (tickets.some((one) => one.ticketStatus === "valid")) return true;
  }
  return false;
}

/** Whether a friend still has a ticket that they got as a gift from this order. */
export async function hasValidGifts(db: Db, orderId: string): Promise<boolean> {
  const own = await findTickets(db, [orderId]);
  const shared = own.filter((one) => one.ticketStatus === "shared");
  if (shared.length === 0) return false;
  const friends = await db
    .select({ orderId: order.id })
    .from(ticketInvitation)
    .innerJoin(order, eq(ticketInvitation.orderId, order.id))
    .where(
      and(
        inArray(
          ticketInvitation.ticketId,
          shared.map((one) => one.id),
        ),
        eq(ticketInvitation.kind, "gift"),
        ofCustomers,
      ),
    );
  const tickets = await findTickets(
    db,
    friends.map((one) => one.orderId),
  );
  return tickets.some((one) => one.ticketStatus === "valid");
}
