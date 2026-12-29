import { notFound } from "next/navigation";
import { Column, Columns } from "../../../components/columns.tsx";
import { ConcertDrawing } from "../../../components/concert-drawing.tsx";
import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { ZoneNote } from "../../../components/zone-note.tsx";
import { concertNews } from "../../../lib/concert-words.ts";
import { findConcert, type Concert } from "../../../lib/concert.ts";
import type { Words } from "../../../lib/texts/index.ts";
import { words } from "../../../lib/words.ts";
import { HoldForm } from "./hold-form.tsx";
import { ticketTypesOf } from "./ticket-types.tsx";

// Asked on every visit. lib/concert.ts decides how long an answer is kept.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const concert = await load((await params).id);
  const t = await words();
  if (concert === null) return { title: t.common.notFound };
  return {
    title: concert === "unavailable" ? t.concert.title : concert.name,
  };
}

export default async function ConcertPage({ params }: Props) {
  const concert = await load((await params).id);
  if (concert === null) notFound();
  const t = await words();
  if (concert === "unavailable") {
    return (
      <PageFrame title={t.concert.title}>
        <Message>
          <p>{t.concerts.unavailable}</p>
        </Message>
      </PageFrame>
    );
  }
  const news = concertNews(t, concert);
  return (
    <PageFrame
      width="wide"
      title={concert.name}
      banner={<ConcertDrawing seed={concert.id} size="banner" />}
    >
      <Columns>
        <Column>
          {news && (
            <p>
              <Status tone={news.tone}>{news.words}</Status>
            </p>
          )}
          <RowList rows={facts(t, concert)} />
        </Column>
        <Column>
          <h2>{t.choose.title}</h2>
          <HoldForm
            concertId={concert.id}
            ticketTypes={ticketTypesOf(t, concert)}
          />
        </Column>
      </Columns>
      <TextLink href="/">{t.nav.allConcerts}</TextLink>
    </PageFrame>
  );
}

function facts(t: Words, concert: Concert) {
  const { location, doorTime, startDate, endDate } = concert;
  const { timeZone } = location;
  const time = (moment: string) => (
    <span>
      {t.time(moment, timeZone)} <ZoneNote timeZone={timeZone} />
    </span>
  );
  // The old date of a postponed concert is no longer its date.
  const when =
    concert.eventStatus === "postponed"
      ? []
      : [
          {
            label: t.concert.date,
            value: <span>{t.day(startDate, timeZone)}</span>,
          },
          ...(doorTime
            ? [{ label: t.concert.doors, value: time(doorTime) }]
            : []),
          { label: t.concert.starts, value: time(startDate) },
          ...(endDate ? [{ label: t.concert.ends, value: time(endDate) }] : []),
        ];
  return [
    ...when,
    {
      label: t.concert.whoPlays,
      value: <span>{concert.performer.map((one) => one.name).join(", ")}</span>,
    },
    { label: t.concert.venue, value: <span>{location.name}</span> },
    {
      label: t.concert.address,
      value: (
        <span>
          {location.streetAddress}, {location.addressLocality}
        </span>
      ),
    },
    {
      label: t.concert.organizer,
      value: <span>{concert.organizer.name}</span>,
    },
  ];
}

async function load(id: string) {
  try {
    return await findConcert(id);
  } catch {
    return "unavailable" as const;
  }
}
