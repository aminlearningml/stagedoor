import type { OfferAvailability } from "../../generated/graphql.ts";

/** "Few left" from this number down (RFC-001). */
const few = 10;

export function offerAvailability(
  offer: {
    validFrom: Date;
    validThrough: Date | null;
    offerStatus: "active" | "paused" | "withdrawn";
    left: number;
  },
  musicEvent: { startDate: Date; eventStatus: string },
  now: Date,
): OfferAvailability {
  // The first line that fits wins, in the order of RFC-001.
  if (
    isOver(musicEvent, now) ||
    (offer.validThrough && offer.validThrough <= now)
  )
    return "saleEnded";
  if (offer.validFrom > now) return "onSaleLater";
  if (offer.left === 0) return "soldOut";
  if (offer.offerStatus === "paused") return "salePaused";
  return offer.left <= few ? "limitedAvailability" : "inStock";
}

/**
 * The label of a whole concert, from the places left in all types whose sale has not ended.
 * Without such a type, or for a concert that is over, there is nothing to say.
 */
export function musicEventAvailability(
  openTypes: number,
  left: number,
): OfferAvailability | null {
  if (openTypes === 0) return null;
  if (left === 0) return "soldOut";
  return left <= few ? "limitedAvailability" : "inStock";
}

const isOver = (
  musicEvent: { startDate: Date; eventStatus: string },
  now: Date,
): boolean =>
  musicEvent.eventStatus === "cancelled" ||
  // The old date of a postponed concert says nothing about whether it has started.
  (musicEvent.eventStatus !== "postponed" && musicEvent.startDate <= now);
