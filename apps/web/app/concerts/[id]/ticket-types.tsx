import { Status } from "../../../components/status.tsx";
import { isForSale, isSeated, offerLabel } from "../../../lib/concert-words.ts";
import type { Concert } from "../../../lib/concert.ts";
import type { Words } from "../../../lib/texts/index.ts";
import type { TicketType } from "./basket.tsx";

/** What the browser needs to know about the ticket types of a concert. */
export const ticketTypesOf = (t: Words, concert: Concert): TicketType[] =>
  concert.offers.map((offer) => {
    const label = offerLabel(t, offer, concert.location.timeZone);
    return {
      id: offer.id,
      name: offer.name,
      priceInCents: offer.priceInCents,
      feeInCents: offer.feeInCents,
      priceCurrency: offer.priceCurrency,
      isForSale: isForSale(offer),
      isSeated: isSeated(offer),
      label: label && <Status tone={label.tone}>{label.words}</Status>,
    };
  });
