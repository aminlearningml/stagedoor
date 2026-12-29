import type { Concert } from "./concert.ts";
import { formatDay } from "./format.ts";

export interface Label {
  tone: "good" | "warning" | "bad" | "quiet";
  words: string;
}

/** The label of a ticket type, or none when there is nothing to say (RFC-001). */
export function offerLabel(
  offer: Concert["offers"][number],
  timeZone: string,
): Label | null {
  switch (offer.availability) {
    case "saleEnded":
      return { tone: "quiet", words: "Sale ended" };
    case "onSaleLater":
      return {
        tone: "quiet",
        words: `On sale from ${formatDay(offer.validFrom, timeZone)}`,
      };
    case "soldOut":
      return { tone: "bad", words: "Sold out" };
    case "salePaused":
      return { tone: "quiet", words: "Sale paused" };
    case "limitedAvailability":
      return { tone: "warning", words: "Few left" };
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
export function concertNews(concert: Concert): Label | null {
  if (concert.eventStatus === "cancelled")
    return { tone: "bad", words: "Cancelled" };
  if (concert.eventStatus === "postponed")
    return {
      tone: "warning",
      words: "Postponed. The new date isn't known yet.",
    };
  if (concert.hasStarted)
    return { tone: "quiet", words: "This concert has started or is over." };
  if (concert.eventStatus === "rescheduled")
    return { tone: "warning", words: "New date" };
  return null;
}

/** The label of a concert in the list, where there is less room. */
export function listLabel(
  concert: Pick<Concert, "eventStatus"> & {
    availability?: string | null | undefined;
  },
): Label | null {
  if (concert.eventStatus === "cancelled")
    return { tone: "bad", words: "Cancelled" };
  if (concert.eventStatus === "postponed")
    return { tone: "warning", words: "Postponed" };
  if (concert.availability === "soldOut")
    return { tone: "bad", words: "Sold out" };
  if (concert.availability === "limitedAvailability")
    return { tone: "warning", words: "Few left" };
  if (concert.eventStatus === "rescheduled")
    return { tone: "warning", words: "New date" };
  return null;
}
