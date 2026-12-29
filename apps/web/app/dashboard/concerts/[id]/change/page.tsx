import { Column, Columns } from "../../../../../components/columns.tsx";
import { LinkRow } from "../../../../../components/link-row.tsx";
import { Message } from "../../../../../components/message.tsx";
import { NeedsScript } from "../../../../../components/needs-script.tsx";
import { TextLink } from "../../../../../components/text-link.tsx";
import { findChoices } from "../../../../../lib/organizer.ts";
import { venueClock } from "../../../../../lib/venue-time.ts";
import { words } from "../../../../../lib/words.ts";
import { ChangeButton } from "../../../change-button.tsx";
import { Frame } from "../../../frame.tsx";
import { isBarred } from "../../../work.ts";
import { concertPath, findPage } from "../concert-frame.tsx";
import { CancelForm } from "./cancel-form.tsx";
import { MoveForm } from "./move-form.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.moveOrCancel,
});

export default async function ChangePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { work, concert } = await findPage(id, `${concertPath(id)}/change`);
  const t = await words();
  const o = t.organizer;
  const c = o.change;
  const zone = concert.location.timeZone;
  const start = venueClock(concert.startDate, zone);
  const time = (moment: string | null | undefined) =>
    moment ? venueClock(moment, zone).slice(11) : "";
  const body = { musicEventId: concert.id, version: concert.version };
  const canChange =
    concert.isCancellable || concert.isPostponable || concert.isMovable;
  const places = concert.isMovable ? (await findChoices()).places : [];

  return (
    <Frame t={t} work={work} title={c.title(concert.name)}>
      <TextLink href={concertPath(concert.id)}>{o.tabs.sales}</TextLink>
      <p>
        {c.sold(new Intl.NumberFormat(t.locale).format(concert.sales.sold))}
      </p>
      {!canChange && (
        <Message>
          <p>{isBarred(work) ? c.shared : c.nothing}</p>
          {isBarred(work) && (
            <TextLink href="/sign-up">{o.createAccount}</TextLink>
          )}
        </Message>
      )}
      <NeedsScript>
        <Columns>
          {concert.isMovable && (
            <Column isMain>
              <h2>{c.move}</h2>
              <MoveForm
                key={concert.version}
                {...body}
                places={places.filter((place) =>
                  concert.seatMap
                    ? place.id === concert.location.id
                    : place.priceCurrency === concert.priceCurrency,
                )}
                hasSeats={Boolean(concert.seatMap)}
                was={{
                  placeId: concert.location.id,
                  date: start.slice(0, 10),
                  doors: time(concert.doorTime),
                  start: start.slice(11),
                  end: time(concert.endDate),
                }}
              />
            </Column>
          )}
          {(concert.isPostponable || concert.isCancellable) && (
            <Column isMain>
              {concert.isPostponable && (
                <>
                  <h2>{c.postpone}</h2>
                  <p>{c.postponeText}</p>
                  <LinkRow>
                    <ChangeButton
                      change="postpone"
                      body={body}
                      sure={{ question: c.postponeText, yes: c.postponeButton }}
                    >
                      {c.postponeButton}
                    </ChangeButton>
                  </LinkRow>
                </>
              )}
              {concert.isCancellable && (
                <>
                  <h2>{c.cancel}</h2>
                  <p>{c.cancelText}</p>
                  <CancelForm {...body} name={concert.name} />
                </>
              )}
            </Column>
          )}
        </Columns>
      </NeedsScript>
    </Frame>
  );
}
