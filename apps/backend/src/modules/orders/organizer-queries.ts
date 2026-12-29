// What organisers and Stagedoor see of orders, requests and refunds (RFC-006, section 5).
import { and, asc, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  OrganizerOrder,
  OrganizerRefundRequest,
  PlatformRefundRequest,
  QueryResolvers,
} from "../../generated/graphql.ts";
import { readId, writeId } from "../../ids.ts";
import {
  findDashboardConcert,
  findOrganizerConcerts,
  price,
} from "../catalog/index.ts";
import {
  currentDashboardUser,
  currentPlatformUser,
  findPermissions,
  type Permission,
} from "../identity/index.ts";
import { findPlatformOrder } from "./accounts.ts";
import { findAnyOrder, findAnyOrders } from "./queries.ts";
import { order, payment, refund, refundItem, refundRequest } from "./tables.ts";

const mostAtOnce = 50;

type Order = NonNullable<Awaited<ReturnType<typeof findAnyOrder>>>;

/** Named one by one: an organiser never learns who the customer is. */
const forOrganizer = (found: Order): OrganizerOrder => {
  const tickets = found.orderedItem.flatMap((item) => item.tickets);
  return {
    id: found.id,
    dateCreated: found.dateCreated,
    orderStatus: found.orderStatus,
    orderedItem: found.orderedItem,
    ticketCount: found.ticketCount,
    validTicketCount: tickets.filter((one) => one.ticketStatus === "valid")
      .length,
    totalInCents: found.totalInCents,
    total: found.total,
    refundedInCents: found.refundedInCents,
    refunded: found.refunded,
    priceCurrency: found.priceCurrency,
    refundRequests: found.refundRequests,
  };
};

async function orderOfRequest(db: Db, requestId: string) {
  const [row] = await db
    .select({ orderId: refundRequest.orderId })
    .from(refundRequest)
    .where(eq(refundRequest.id, requestId));
  const found = row && (await findAnyOrder(db, row.orderId));
  const request = found?.refundRequests.find((one) => one.id === requestId);
  if (!found || !request) throw new Error("This request is missing");
  return { found, request };
}

/** After the permission is checked. */
export async function findOrganizerRequest(
  db: Db,
  requestId: string,
  userId: string,
): Promise<OrganizerRefundRequest> {
  const [one] = await organizerRequests(db, [requestId], userId);
  return one!;
}

async function organizerRequests(
  db: Db,
  requestIds: string[],
  userId: string,
): Promise<OrganizerRefundRequest[]> {
  const found = await Promise.all(
    requestIds.map((id) => orderOfRequest(db, id)),
  );
  const [first] = found;
  if (!first) return [];
  const [owner] = await db
    .select({ organizerId: order.organizerId })
    .from(order)
    .where(eq(order.id, first.found.id));
  const permissions = await findPermissions(db, userId, owner!.organizerId);
  if (!permissions) throw new Error("The permission was checked before");
  const concerts = await findOrganizerConcerts(
    db,
    [...new Set(found.map((one) => one.found.musicEvent.id))],
    permissions,
    userId,
  );
  return found.map(({ found: its, request }) => ({
    request,
    order: forOrganizer(its),
    musicEvent: concerts.find((one) => one.id === its.musicEvent.id)!,
  }));
}

export async function findPlatformRequest(
  db: Db,
  requestId: string,
): Promise<PlatformRefundRequest> {
  const { found, request } = await orderOfRequest(db, requestId);
  return { request, order: (await findPlatformOrder(db, found.id))! };
}

function checkFirst(first: number): void {
  if (first < 1 || first > mostAtOnce)
    throw refusal("invalidInput", `first must be from 1 to ${mostAtOnce}`);
}

function readCursor(
  table: "Order" | "RefundRequest",
  after: string | null | undefined,
): string | undefined {
  if (after == null) return undefined;
  const id = readId(table, after);
  if (!id) throw refusal("invalidInput", "Unknown cursor");
  return id;
}

/** The concert, when the caller may see its money. Undefined like organizerMusicEvent. */
async function findOwnConcert(db: Db, userId: string, readableId: string) {
  const id = readId("MusicEvent", readableId);
  if (!id) return undefined;
  const found = await findDashboardConcert(db, id);
  if (!found) return undefined;
  const permissions = await findPermissions(db, userId, found.organizerId);
  if (!permissions) return undefined;
  may(permissions, "MusicEvent.viewIncome");
  return { id, ...found };
}

function may(permissions: ReadonlySet<Permission>, permission: Permission) {
  if (!permissions.has(permission))
    throw refusal("forbidden", "Your role doesn't allow this");
}

export function salesQueries(
  db: Db,
): Pick<
  QueryResolvers,
  | "organizerOrders"
  | "organizerRefundRequests"
  | "platformRefundRequests"
  | "platformIncome"
  | "musicEventRefunds"
> {
  return {
    async organizerOrders(_parent, { musicEventId, first, after }, caller) {
      const userId = await currentDashboardUser(db, caller);
      const concert = await findOwnConcert(db, userId, musicEventId);
      if (!concert) throw refusal("notFound", "We can't find this concert");
      checkFirst(first);
      const last = readCursor("Order", after);
      const rows = await db
        .select({ id: order.id })
        .from(order)
        .where(
          and(
            eq(order.musicEventId, concert.id),
            last ? lt(order.id, last) : undefined,
            or(
              eq(order.orderStatus, "paid"),
              // Cancelled after payment: tickets went back.
              and(
                eq(order.orderStatus, "cancelled"),
                sql`exists (select 1 from ${refundItem}
                  join ${refund} on ${refund.id} = ${refundItem.refundId}
                  join ${payment} on ${payment.id} = ${refund.paymentId}
                  where ${payment.orderId} = ${order.id})`,
              ),
            ),
          ),
        )
        .orderBy(desc(order.id))
        .limit(first + 1);
      const page = rows.slice(0, first);
      const found = await findAnyOrders(
        db,
        page.map((row) => row.id),
      );
      return {
        orders: found.map(forOrganizer),
        nextCursor:
          rows.length > first ? writeId("Order", page.at(-1)!.id) : null,
      };
    },

    async organizerRefundRequests(_parent, input, caller) {
      const userId = await currentDashboardUser(db, caller);
      const organizerId = readId("Organization", input.organizerId);
      const permissions =
        organizerId && (await findPermissions(db, userId, organizerId));
      if (!permissions)
        throw refusal("notFound", "We can't find this organiser");
      may(permissions, "RefundRequest.decide");
      checkFirst(input.first);
      const last = readCursor("RefundRequest", input.after);
      const rows = await db
        .select({ id: refundRequest.id })
        .from(refundRequest)
        .innerJoin(order, eq(order.id, refundRequest.orderId))
        .where(
          and(
            eq(order.organizerId, organizerId),
            eq(refundRequest.requestStatus, input.requestStatus),
            last ? gt(refundRequest.id, last) : undefined,
          ),
        )
        .orderBy(asc(refundRequest.id))
        .limit(input.first + 1);
      const page = rows.slice(0, input.first);
      return {
        refundRequests: await organizerRequests(
          db,
          page.map((row) => row.id),
          userId,
        ),
        nextCursor:
          rows.length > input.first
            ? writeId("RefundRequest", page.at(-1)!.id)
            : null,
      };
    },

    /** Our fee of every ticket that was sold, less the fees that went back. */
    async platformIncome(_parent, _input, caller) {
      await currentPlatformUser(db, caller, "PlatformIncome.view");
      const { rows } = await db.execute<{
        priceCurrency: string;
        cents: number;
      }>(sql`
        with sold as (
          select o.id, o."priceCurrency" from "Order" o
          where o."orderStatus" = 'paid' or exists (
            select 1 from "Payment" p join "Refund" r on r."paymentId" = p.id
              join "RefundItem" i on i."refundId" = r.id
            where p."orderId" = o.id)
        )
        select s."priceCurrency",
          (sum(
            (select coalesce(sum(l."feeInCents" * l."orderQuantity"), 0)
               from "OrderItem" l where l."orderId" = s.id)
            - (select coalesce(sum(i."feeInCents"), 0)
               from "Payment" p join "Refund" r on r."paymentId" = p.id
                 join "RefundItem" i on i."refundId" = r.id
               where p."orderId" = s.id)
          ))::float8 as cents
        from sold s group by s."priceCurrency" order by s."priceCurrency"`);
      return rows.map(({ priceCurrency, cents }) => ({
        priceCurrency,
        feesInCents: cents,
        fees: price(cents),
      }));
    },

    async platformRefundRequests(_parent, { first, after }, caller) {
      await currentPlatformUser(db, caller, "RefundRequest.review");
      checkFirst(first);
      const last = readCursor("RefundRequest", after);
      const rows = await db
        .select({ id: refundRequest.id })
        .from(refundRequest)
        .where(
          and(
            eq(refundRequest.requestStatus, "inReview"),
            last ? gt(refundRequest.id, last) : undefined,
          ),
        )
        .orderBy(asc(refundRequest.id))
        .limit(first + 1);
      const page = rows.slice(0, first);
      return {
        refundRequests: await Promise.all(
          page.map((row) => findPlatformRequest(db, row.id)),
        ),
        nextCursor:
          rows.length > first
            ? writeId("RefundRequest", page.at(-1)!.id)
            : null,
      };
    },

    async musicEventRefunds(_parent, { musicEventId }, caller) {
      const userId = await currentDashboardUser(db, caller);
      const concert = await findOwnConcert(db, userId, musicEventId);
      if (!concert) return null;
      const totals = await db.execute<{
        waiting: number;
        open: number;
        complete: number;
        cents: number;
      }>(sql`
        select
          (select count(*)::int from "Order" o
             where o."musicEventId" = ${concert.id} and ${concert.eventStatus === "cancelled"}
               and o."orderStatus" in ('paymentDue', 'paid')) as waiting,
          count(r.id) filter (where r."refundStatus" <> 'complete')::int as open,
          count(r.id) filter (where r."refundStatus" = 'complete')::int as complete,
          coalesce(sum(r."amountInCents") filter (where r."refundStatus" = 'complete'), 0)::float8 as cents
        from "Refund" r
          join "Payment" p on p.id = r."paymentId"
          join "Order" o on o.id = p."orderId"
        where o."musicEventId" = ${concert.id}`);
      const row = totals.rows[0]!;
      return {
        waitingOrders: row.waiting,
        openRefunds: row.open,
        completeRefunds: row.complete,
        refundedInCents: row.cents,
        refunded: price(row.cents),
        priceCurrency: concert.priceCurrency,
      };
    },
  };
}
