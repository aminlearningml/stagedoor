// How a customer gets money back, and when (RFC-006, sections 3 and 9).
import type { RefundOption } from "../../generated/graphql.ts";
import { hasStarted } from "../catalog/index.ts";

/** Stagedoor accepts at once when the customer asked so many days before the start. */
const daysInTime = 7;

interface Concert {
  eventStatus: string;
  startDate: Date;
  lastChange?:
    | { version: number; refundDeadlineDate?: Date | null | undefined }
    | null
    | undefined;
}

export function refundOption(
  order: { orderStatus: string; musicEventVersion: number },
  concert: Concert,
  now: Date,
): RefundOption {
  if (
    order.orderStatus !== "paid" ||
    concert.eventStatus === "cancelled" ||
    hasStarted(concert, now)
  )
    return "none";
  const change = concert.lastChange;
  if (!change || change.version <= order.musicEventVersion) return "onRequest";
  // No deadline while there is no new date.
  return !change.refundDeadlineDate || now < change.refundDeadlineDate
    ? "atOnce"
    : "onRequest";
}

/** A postponed concert has no date, so every request is in time. */
export const isInTime = (dateCreated: Date, concert: Concert): boolean =>
  concert.eventStatus === "postponed" ||
  concert.startDate.getTime() - dateCreated.getTime() >=
    daysInTime * 86_400_000;
