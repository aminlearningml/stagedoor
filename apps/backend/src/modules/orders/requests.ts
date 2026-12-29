// A customer asks for money back, the organiser decides, and then Stagedoor (RFC-006, section 9).
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type {
  RequestRefundInput,
  ReviewRefundRequestInput,
} from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { databaseNow, findConcertState } from "../catalog/index.ts";
import {
  checkText,
  currentDashboardUser,
  currentPlatformUser,
  findPermissions,
  findPlatformRole,
  isBarredAsShared,
  saveAuditEntry,
} from "../identity/index.ts";
import { findTickets } from "../inventory/index.ts";
import { saveOrderEmail, type SendSoon } from "../notifications/index.ts";
import { closeInvitation } from "./invitation-jobs.ts";
import { isOf } from "./queries.ts";
import { isInTime, refundOption } from "./refund-rules.ts";
import { returnAndRefund } from "./returns.ts";
import { order, refundRequest, refundRequestItem } from "./tables.ts";
import { emailOf } from "./tell.ts";
import { findLinks, findSource } from "./transfers.ts";

/** For refundOption: a gift of a customer has money behind it. */
const asPaid = async (db: Db, found: typeof order.$inferSelect) => ({
  ...found,
  isGiftOfCustomer: !!(await findSource(db, found.id)),
});

/** Asks the worker to send the money back now, as soon as the transaction is saved. */
export type RefundSoon = (db: Db) => Promise<void>;

export interface Jobs {
  sendSoon: SendSoon;
  refundSoon: RefundSoon;
}

/** After so many requests that were declined or withdrawn, an order gets no more. */
const mostRefused = 3;

type Request = typeof refundRequest.$inferSelect;
type Order = typeof order.$inferSelect;

/** Gives the UUID of the order. */
export async function requestRefund(
  db: Db,
  jobs: Jobs,
  customerId: string,
  input: RequestRefundInput,
): Promise<string> {
  const orderId = readId("Order", input.orderId);
  const notFound = refusal("notFound", "We can't find this order");
  if (!orderId) throw notFound;
  await db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(order)
      .where(and(eq(order.id, orderId), isOf(customerId)))
      .for("update");
    if (!found) throw notFound;
    const ids = input.ticketIds.map((id) => readId("Ticket", id));
    const earlier = await transaction
      .select()
      .from(refundRequest)
      .where(eq(refundRequest.orderId, orderId))
      .orderBy(desc(refundRequest.id));
    const waiting = earlier.find(
      (one) => one.requestStatus === "open" || one.requestStatus === "inReview",
    );
    const approved = earlier.find((one) => one.requestStatus === "approved");
    const concert = await findConcertState(transaction, found.musicEventId);
    if (!concert) throw new Error("The concert of an order is missing");
    const option = refundOption(
      await asPaid(transaction, found),
      concert,
      await databaseNow(transaction),
    );
    // A double press does nothing more, also when the order is closed by now. But one that
    // waits doesn't keep a customer from money that nobody has to accept any more.
    for (const same of [option === "atOnce" ? undefined : waiting, approved])
      if (same && (await isFor(transaction, same.id, ids))) return;
    if (found.orderStatus !== "paid")
      throw refusal("orderClosed", "This order has no tickets to return");
    if (concert.eventStatus === "cancelled")
      throw refusal(
        "concertCancelled",
        "This concert is cancelled: your money comes back by itself",
      );
    if (option === "none")
      throw refusal("concertStarted", "This concert has started");
    const valid = (await findTickets(transaction, [orderId])).filter(
      (one) => one.ticketStatus === "valid",
    );
    if (ids.length === 0)
      throw wrongField("ticketIds", "Choose the tickets to return");
    const chosen = ids.map((id, index) => {
      const ticket = valid.find((one) => one.id === id);
      if (!ticket || ids.indexOf(id) < index)
        throw wrongField(
          `ticketIds.${index}`,
          "Choose valid tickets of this order, each once",
        );
      return ticket.id;
    });
    // A friend who is paying for one of them comes first. A link that waits ends here.
    for (const { link, friendStatus } of await findLinks(transaction, chosen)) {
      if (friendStatus === "paymentDue")
        throw refusal("ticketShared", "A friend is paying for this ticket");
      if (link.invitationStatus === "open")
        await closeInvitation(transaction, link.id, "withdrawn");
    }
    // One that a new request replaces doesn't count: nobody decided on it.
    const refused = earlier.filter(
      (one) =>
        one.requestStatus === "declined" ||
        (one.requestStatus === "withdrawn" && one.decidedByUserId !== null),
    );
    // After a move it is a right, so what the organiser declined before doesn't count.
    if (option === "onRequest" && refused.length >= mostRefused)
      throw refusal("requestLimit", "You can't ask again for this order");
    if (waiting)
      await transaction
        .update(refundRequest)
        .set({ requestStatus: "withdrawn", dateDecided: sql`now()` })
        .where(eq(refundRequest.id, waiting.id));
    const [added] = await transaction
      .insert(refundRequest)
      .values({
        orderId,
        requestedByUserId: customerId,
        reason: input.reason,
        ...(option === "atOnce" && {
          requestStatus: "approved" as const,
          dateDecided: sql`now()`,
        }),
      })
      .returning();
    await transaction
      .insert(refundRequestItem)
      .values(
        chosen.map((ticketId) => ({ refundRequestId: added!.id, ticketId })),
      );
    if (option === "atOnce")
      await approve(transaction, jobs, found, added!.id, "eventMoved");
  });
  return orderId;
}

/** Gives the UUID of the order. */
export async function withdrawRefundRequest(
  db: Db,
  customerId: string,
  readableId: string,
): Promise<string> {
  return db.transaction(async (transaction) => {
    const { request, found } = await lockRequest(
      transaction,
      readableId,
      customerId,
    );
    if (request.requestStatus === "withdrawn") return found.id;
    checkWaiting(request);
    await transaction
      .update(refundRequest)
      .set({
        requestStatus: "withdrawn",
        decidedByUserId: customerId,
        dateDecided: sql`now()`,
      })
      .where(eq(refundRequest.id, request.id));
    return found.id;
  });
}

/** The organiser's yes or no. Gives the UUID of the request. */
export async function answerAsOrganizer(
  db: Db,
  jobs: Jobs,
  caller: Caller,
  input: { refundRequestId: string; reason?: string },
): Promise<string> {
  const userId = await currentDashboardUser(db, caller);
  const isNo = input.reason !== undefined;
  return db.transaction(async (transaction) => {
    const notFound = refusal("notFound", "We can't find this request");
    const id = readId("RefundRequest", input.refundRequestId);
    const [owner] = id
      ? await transaction
          .select({ organizerId: order.organizerId })
          .from(refundRequest)
          .innerJoin(order, eq(order.id, refundRequest.orderId))
          .where(eq(refundRequest.id, id))
      : [];
    const permissions =
      owner && (await findPermissions(transaction, userId, owner.organizerId));
    // Another organiser's request looks like one that doesn't exist.
    if (!permissions) throw notFound;
    if (!permissions.has("RefundRequest.decide"))
      throw refusal("forbidden", "Your role doesn't allow this");
    if (await isBarredAsShared(transaction, userId, "RefundRequest.decide"))
      throw refusal(
        "sharedAccount",
        "A shared demo account can't do this: make your own account",
      );
    const { request, found } = await lockRequest(
      transaction,
      input.refundRequestId,
    );
    // The same answer twice changes nothing.
    if (
      isNo
        ? request.requestStatus === "declined"
        : request.acceptedByUserId !== null &&
          (request.requestStatus === "inReview" ||
            request.requestStatus === "approved")
    )
      return request.id;
    const concert = await findConcertState(transaction, found.musicEventId);
    if (!concert) throw new Error("The concert of an order is missing");
    // After a cancellation the worker gives everything back.
    if (request.requestStatus !== "open" || concert.eventStatus === "cancelled")
      throw closed();
    const audit = {
      userId,
      organizerId: found.organizerId,
      subjectId: request.id,
    };
    if (isNo) {
      await decline(
        transaction,
        jobs,
        found,
        request.id,
        userId,
        checkReason("reason", input.reason!),
      );
      await saveAuditEntry(transaction, {
        ...audit,
        action: "RefundRequest.declined",
      });
      return request.id;
    }
    // An admin's yes for the owner is Stagedoor's yes too.
    const platform = await findPlatformRole(transaction, userId);
    const isStagedoor = !!platform?.permissions.includes(
      "RefundRequest.decide",
    );
    // After a move it is a right, also for a request from before it: nobody reviews that.
    const isApproved =
      isStagedoor ||
      isInTime(request.dateCreated, concert) ||
      refundOption(
        await asPaid(transaction, found),
        concert,
        await databaseNow(transaction),
      ) === "atOnce";
    await transaction
      .update(refundRequest)
      .set({
        acceptedByUserId: userId,
        dateAccepted: sql`now()`,
        requestStatus: isApproved ? "approved" : "inReview",
        ...(isApproved && {
          dateDecided: sql`now()`,
          decidedByUserId: userId,
        }),
      })
      .where(eq(refundRequest.id, request.id));
    await saveAuditEntry(transaction, {
      ...audit,
      action: "RefundRequest.accepted",
    });
    if (isApproved) {
      await approve(transaction, jobs, found, request.id, "requested");
      await saveAuditEntry(transaction, {
        ...audit,
        action: "RefundRequest.approved",
      });
    }
    return request.id;
  });
}

/** Stagedoor's yes or no to a late request. Gives the UUID of the request. */
export async function reviewRefundRequest(
  db: Db,
  jobs: Jobs,
  caller: Caller,
  input: ReviewRefundRequestInput,
): Promise<string> {
  const userId = await currentPlatformUser(db, caller, "RefundRequest.review");
  return db.transaction(async (transaction) => {
    const { request, found } = await lockRequest(
      transaction,
      input.refundRequestId,
    );
    if (request.requestStatus === "open")
      throw refusal(
        "waitingForOrganizer",
        "The organiser has to say yes first",
      );
    // The same decision twice changes nothing.
    if (request.requestStatus === (input.isApproved ? "approved" : "declined"))
      return request.id;
    if (input.isApproved && input.declineReason != null)
      throw wrongField("declineReason", "Leave this out for a yes");
    const reason = input.isApproved
      ? undefined
      : checkReason("declineReason", input.declineReason ?? "");
    const concert = await findConcertState(transaction, found.musicEventId);
    if (
      request.requestStatus !== "inReview" ||
      concert?.eventStatus === "cancelled"
    )
      throw closed();
    if (reason === undefined) {
      await transaction
        .update(refundRequest)
        .set({
          requestStatus: "approved",
          decidedByUserId: userId,
          dateDecided: sql`now()`,
        })
        .where(eq(refundRequest.id, request.id));
      await approve(transaction, jobs, found, request.id, "requested");
    } else {
      await decline(transaction, jobs, found, request.id, userId, reason);
    }
    await saveAuditEntry(transaction, {
      userId,
      organizerId: found.organizerId,
      subjectId: request.id,
      action:
        reason === undefined
          ? "RefundRequest.approved"
          : "RefundRequest.declined",
    });
    return request.id;
  });
}

/**
 * The request and its order. The order's own row is locked first, as every step that changes an
 * order (ADR-004), and then the request is read.
 */
async function lockRequest(
  db: Db,
  readableId: string,
  customerId?: string,
): Promise<{ request: Request; found: Order }> {
  const notFound = refusal("notFound", "We can't find this request");
  const id = readId("RefundRequest", readableId);
  if (!id) throw notFound;
  const [found] = await db
    .select()
    .from(order)
    .where(
      and(
        inArray(
          order.id,
          db
            .select({ orderId: refundRequest.orderId })
            .from(refundRequest)
            .where(eq(refundRequest.id, id)),
        ),
        customerId ? isOf(customerId) : undefined,
      ),
    )
    .for("update");
  if (!found) throw notFound;
  const [request] = await db
    .select()
    .from(refundRequest)
    .where(eq(refundRequest.id, id));
  return { request: request!, found };
}

const closed = () =>
  refusal("requestClosed", "This request can't change any more");

function checkWaiting({ requestStatus }: Request): void {
  if (requestStatus !== "open" && requestStatus !== "inReview") throw closed();
}

const checkReason = (field: "reason" | "declineReason", reason: string) =>
  checkText(field, reason, { min: 5, max: 500 });

/** Whether a request is for exactly these tickets. */
async function isFor(
  db: Db,
  requestId: string,
  ticketIds: (string | undefined)[],
): Promise<boolean> {
  const rows = await db
    .select()
    .from(refundRequestItem)
    .where(eq(refundRequestItem.refundRequestId, requestId));
  return (
    rows.length === ticketIds.length &&
    rows.every((row) => ticketIds.includes(row.ticketId))
  );
}

/** Returns the tickets of a request that is approved, and tells the customer. */
async function approve(
  db: Db,
  { sendSoon, refundSoon }: Jobs,
  found: Order,
  requestId: string,
  reason: "eventMoved" | "requested",
): Promise<void> {
  const items = await db
    .select()
    .from(refundRequestItem)
    .where(eq(refundRequestItem.refundRequestId, requestId));
  // After a move the fee goes back too, also for a request from before the move (RFC-007).
  const concert = await findConcertState(db, found.musicEventId);
  if (!concert) throw new Error("The concert of an order is missing");
  const isMoved =
    refundOption(await asPaid(db, found), concert, await databaseNow(db)) ===
    "atOnce";
  const toGiver = await returnAndRefund(
    db,
    found.id,
    items.map((item) => item.ticketId),
    isMoved ? "eventMoved" : reason,
  );
  await tellDecision(db, sendSoon, found, requestId);
  if (toGiver) {
    const [giver] = await db
      .select({ id: order.id, customerId: order.customerId })
      .from(order)
      .where(eq(order.id, toGiver.giverOrderId));
    await saveOrderEmail(db, sendSoon, {
      recipientUserId: giver!.customerId,
      template: "giftRefunded",
      subjectId: toGiver.refundId,
      email: await emailOf(db, giver!),
    });
  }
  await refundSoon(db);
}

async function decline(
  db: Db,
  { sendSoon }: Jobs,
  found: Order,
  requestId: string,
  userId: string,
  reason: string,
): Promise<void> {
  await db
    .update(refundRequest)
    .set({
      requestStatus: "declined",
      decidedByUserId: userId,
      dateDecided: sql`now()`,
      declineReason: reason,
    })
    .where(eq(refundRequest.id, requestId));
  await tellDecision(db, sendSoon, found, requestId);
}

const tellDecision = async (
  db: Db,
  sendSoon: SendSoon,
  found: Order,
  requestId: string,
) =>
  saveOrderEmail(db, sendSoon, {
    recipientUserId: found.customerId,
    template: "refundDecided",
    subjectId: requestId,
    email: await emailOf(db, found),
  });

/** Out of these concerts, the ones where someone still waits for an answer. */
export async function findConcertsWithOpenRequests(
  db: Db,
  musicEventIds: string[],
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: order.musicEventId })
    .from(refundRequest)
    .innerJoin(order, eq(order.id, refundRequest.orderId))
    .where(
      and(
        inArray(order.musicEventId, musicEventIds),
        inArray(refundRequest.requestStatus, ["open", "inReview"]),
      ),
    );
  return rows.map((row) => row.id);
}
