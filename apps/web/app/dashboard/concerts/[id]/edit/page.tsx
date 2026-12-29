import { redirect } from "next/navigation";
import { NeedsScript } from "../../../../../components/needs-script.tsx";
import { findChoices, type OwnConcert } from "../../../../../lib/organizer.ts";
import type { TypedConcert } from "../../../../../lib/organizer-changes.ts";
import { venueClock } from "../../../../../lib/venue-time.ts";
import { words } from "../../../../../lib/words.ts";
import { ConcertForm } from "../../../concert-form.tsx";
import { Frame } from "../../../frame.tsx";
import { may } from "../../../work.ts";
import { concertPath, findPage } from "../concert-frame.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.edit,
});

export default async function EditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { work, concert } = await findPage(id, `${concertPath(id)}/edit`);
  if (
    concert.datePublished ||
    concert.isExample ||
    !may(work.role, "MusicEvent.edit")
  )
    redirect(concertPath(id));
  const t = await words();
  const o = t.organizer;
  const choices = await findChoices();
  return (
    <Frame t={t} work={work} title={o.form.editTitle(concert.name)}>
      <NeedsScript>
        <ConcertForm
          // A newer version is another form, with what is saved now.
          key={concert.version}
          choices={choices}
          organizerId={concert.organizer.id}
          saved={{ musicEventId: concert.id, version: concert.version }}
          canNameIt={!concert.isListed}
          back={concertPath(concert.id)}
          draft={typed(concert)}
        />
      </NeedsScript>
    </Frame>
  );
}

/** The saved draft, as the form shows it. */
function typed(concert: OwnConcert): TypedConcert {
  const zone = concert.location.timeZone;
  const start = venueClock(concert.startDate, zone);
  const time = (moment: string | null | undefined) =>
    moment ? venueClock(moment, zone).slice(11) : "";
  const capacity = concert.sales.capacity;
  const main = concert.performer[0]?.name;
  return {
    name: concert.name === main ? "" : concert.name,
    performerIds: concert.performer.map(({ id }) => id),
    placeId: concert.location.id,
    seatMapId: concert.seatMap?.id ?? "",
    date: start.slice(0, 10),
    doors: time(concert.doorTime),
    start: start.slice(11),
    end: time(concert.endDate),
    capacity: concert.seatMap ? "" : String(capacity),
    offers: concert.offers.map((offer) => ({
      name: offer.name,
      price: (offer.priceInCents / 100).toFixed(2),
      capacity:
        !concert.seatMap && offer.sales.capacity === capacity
          ? ""
          : String(offer.sales.capacity),
      seatMapAreaId: offer.seatMapArea?.id ?? "",
      from: venueClock(offer.validFrom, zone),
      through: offer.validThrough ? venueClock(offer.validThrough, zone) : "",
    })),
  };
}
