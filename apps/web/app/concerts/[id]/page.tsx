import { notFound } from "next/navigation";
import { ConcertDrawing } from "../../../components/concert-drawing.tsx";
import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { ZoneNote } from "../../../components/zone-note.tsx";
import {
  concertNews,
  isForSale,
  offerLabel,
} from "../../../lib/concert-words.ts";
import { findConcert, type Concert } from "../../../lib/concert.ts";
import { formatDay, formatTime } from "../../../lib/format.ts";
import { HoldForm } from "./hold-form.tsx";

// Asked on every visit. lib/concert.ts decides how long an answer is kept.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const concert = await load((await params).id);
  if (concert === null) return { title: "Not found" };
  return { title: concert === "unavailable" ? "Concert" : concert.name };
}

export default async function ConcertPage({ params }: Props) {
  const concert = await load((await params).id);
  if (concert === null) notFound();
  if (concert === "unavailable") {
    return (
      <PageFrame title="Concert">
        <Message>
          <p>
            We can&apos;t show the concerts right now. Try again in a minute.
          </p>
        </Message>
      </PageFrame>
    );
  }
  const { location } = concert;
  const news = concertNews(concert);
  return (
    <PageFrame title={concert.name}>
      <ConcertDrawing seed={concert.id} />
      {news && (
        <p>
          <Status tone={news.tone}>{news.words}</Status>
        </p>
      )}
      <RowList rows={facts(concert)} />
      <h2>Tickets</h2>
      <HoldForm
        concertId={concert.id}
        ticketTypes={concert.offers.map((offer) => {
          const label = offerLabel(offer, location.timeZone);
          return {
            id: offer.id,
            name: offer.name,
            priceInCents: offer.priceInCents,
            priceCurrency: offer.priceCurrency,
            isForSale: isForSale(offer),
            label: label && <Status tone={label.tone}>{label.words}</Status>,
          };
        })}
      />
      <TextLink href="/">All concerts</TextLink>
    </PageFrame>
  );
}

function facts(concert: Concert) {
  const { location, doorTime, startDate, endDate } = concert;
  const { timeZone } = location;
  const time = (moment: string) => (
    <span>
      {formatTime(moment, timeZone)} <ZoneNote timeZone={timeZone} />
    </span>
  );
  // The old date of a postponed concert is no longer its date.
  const when =
    concert.eventStatus === "postponed"
      ? []
      : [
          {
            label: "Date",
            value: <span>{formatDay(startDate, timeZone)}</span>,
          },
          ...(doorTime ? [{ label: "Doors open", value: time(doorTime) }] : []),
          { label: "Starts", value: time(startDate) },
          ...(endDate ? [{ label: "Ends", value: time(endDate) }] : []),
        ];
  return [
    ...when,
    {
      label: "Who plays",
      value: <span>{concert.performer.map((one) => one.name).join(", ")}</span>,
    },
    { label: "Venue", value: <span>{location.name}</span> },
    {
      label: "Address",
      value: (
        <span>
          {location.streetAddress}, {location.addressLocality}
        </span>
      ),
    },
    { label: "Organiser", value: <span>{concert.organizer.name}</span> },
  ];
}

async function load(id: string) {
  try {
    return await findConcert(id);
  } catch {
    return "unavailable" as const;
  }
}
