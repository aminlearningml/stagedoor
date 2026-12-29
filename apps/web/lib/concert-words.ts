import type { Concert } from "./concert.ts";
import type { Words } from "./texts/index.ts";

export interface Label {
  tone: "good" | "warning" | "bad" | "quiet";
  words: string;
}

/** The label of a ticket type, or none when there is nothing to say (RFC-001). */
export function offerLabel(
  t: Words,
  offer: Concert["offers"][number],
  timeZone: string,
): Label | null {
  switch (offer.availability) {
    case "saleEnded":
      return { tone: "quiet", words: t.concert.saleEnded };
    case "onSaleLater":
      return {
        tone: "quiet",
        words: t.concert.onSaleFrom(t.day(offer.validFrom, timeZone)),
      };
    case "soldOut":
      return { tone: "bad", words: t.concert.soldOut };
    case "salePaused":
      return { tone: "quiet", words: t.concert.salePaused };
    case "limitedAvailability":
      return { tone: "warning", words: t.concert.fewLeft };
    default:
      // inStock: nothing to say.
      return null;
  }
}

/** Whether someone can hold this ticket type now, as far as we know. The backend decides. */
export const isForSale = (offer: Concert["offers"][number]): boolean =>
  offer.availability === "inStock" ||
  offer.availability === "limitedAvailability";

/** What is different about this concert, if anything. */
export function concertNews(t: Words, concert: Concert): Label | null {
  if (concert.eventStatus === "cancelled")
    return { tone: "bad", words: t.concert.cancelled };
  if (concert.eventStatus === "postponed")
    return {
      tone: "warning",
      words: t.concert.postponedLong,
    };
  if (concert.hasStarted) return { tone: "quiet", words: t.concert.over };
  const { lastChange, location } = concert;
  if (lastChange?.kind === "rescheduled")
    return {
      tone: "warning",
      words: lastChange.previousStartDate
        ? t.concert.movedFrom(
            t.day(lastChange.previousStartDate, location.timeZone),
          )
        : t.concert.newDate,
    };
  if (lastChange?.kind === "placeChanged" && lastChange.previousLocation)
    return {
      tone: "warning",
      words: t.concert.movedFromVenue(lastChange.previousLocation.name),
    };
  if (concert.eventStatus === "rescheduled")
    return { tone: "warning", words: t.concert.newDate };
  return null;
}

/** The label of a concert in the list, where there is less room. */
export function listLabel(
  t: Words,
  concert: Pick<Concert, "eventStatus"> & {
    availability?: string | null | undefined;
  },
): Label | null {
  if (concert.eventStatus === "cancelled")
    return { tone: "bad", words: t.concert.cancelled };
  if (concert.eventStatus === "postponed")
    return { tone: "warning", words: t.concert.postponed };
  if (concert.availability === "soldOut")
    return { tone: "bad", words: t.concert.soldOut };
  if (concert.availability === "limitedAvailability")
    return { tone: "warning", words: t.concert.fewLeft };
  if (concert.eventStatus === "rescheduled")
    return { tone: "warning", words: t.concert.newDate };
  return null;
}

/** A ticket type for which someone chooses exact seats. */
export const isSeated = (offer: Concert["offers"][number]): boolean =>
  offer.seatMapArea?.kind === "seated";
