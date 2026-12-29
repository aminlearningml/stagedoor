import { ButtonLink } from "../../components/button.tsx";
import { Message } from "../../components/message.tsx";
import { Status, type Tone } from "../../components/status.tsx";
import { Table } from "../../components/table.tsx";
import { Tabs } from "../../components/tabs.tsx";
import { TextLink } from "../../components/text-link.tsx";
import type { OrganizerMusicEventList } from "../../generated/graphql.ts";
import { findConcerts, type ListedConcert } from "../../lib/organizer.ts";
import type { Words } from "../../lib/texts/index.ts";
import { words } from "../../lib/words.ts";
import { concertsPath, Frame } from "./frame.tsx";
import { findWork, may } from "./work.ts";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.concerts,
});

const lists = ["upcoming", "draft", "past"] as const;

export default async function ConcertsPage({
  searchParams,
}: {
  searchParams: Promise<{
    organizer?: string;
    list?: string;
    after?: string;
  }>;
}) {
  const { organizer, list, after } = await searchParams;
  const work = await findWork("/dashboard", organizer);
  const t = await words();
  const o = t.organizer;
  const id = work.role.organizer.id;
  const which: OrganizerMusicEventList =
    lists.find((one) => one === list) ?? "upcoming";
  const href = (one: string) => `${concertsPath(id)}&list=${one}`;
  const { musicEvents, nextCursor } = await findConcerts(id, which, after);
  const seesIncome = may(work.role, "MusicEvent.viewIncome");

  return (
    <Frame
      t={t}
      work={work}
      title={o.concerts}
      aside={
        may(work.role, "MusicEvent.edit") && (
          <ButtonLink href={`/dashboard/concerts/new?organizer=${id}`}>
            {o.newConcert}
          </ButtonLink>
        )
      }
    >
      <Tabs
        label={o.listsLabel}
        current={href(which)}
        tabs={lists.map((one) => ({ href: href(one), name: o.lists[one] }))}
      />
      {musicEvents.length === 0 ? (
        <p>{o.empty[which]}</p>
      ) : (
        <Table
          label={o.lists[which]}
          columns={[
            o.columns.concert,
            o.columns.venue,
            o.columns.sold,
            ...(seesIncome ? [o.columns.income] : []),
            o.columns.status,
          ]}
          rows={musicEvents.map((concert) => ({
            id: concert.id,
            cells: [
              <>
                <TextLink href={`/dashboard/concerts/${concert.id}`}>
                  {concert.name}
                </TextLink>
                <br />
                {concert.eventStatus === "postponed"
                  ? t.concerts.newDateToCome
                  : t.moment(concert.startDate, concert.location.timeZone)}
              </>,
              concert.location.name,
              o.soldOf(
                count(t, concert.sales.sold),
                count(t, concert.sales.capacity),
              ),
              ...(seesIncome
                ? [
                    t.price(
                      concert.sales.incomeInCents ?? 0,
                      concert.priceCurrency,
                    ),
                  ]
                : []),
              <StatusOf key="status" t={t} concert={concert} which={which} />,
            ],
          }))}
        />
      )}
      {nextCursor && (
        <TextLink
          href={`${href(which)}&after=${encodeURIComponent(nextCursor)}`}
        >
          {o.older}
        </TextLink>
      )}
      {!work.account.isShared && (
        <Message>
          <p>{o.ownNote}</p>
        </Message>
      )}
    </Frame>
  );
}

const count = (t: Words, value: number) =>
  new Intl.NumberFormat(t.locale).format(value);

function StatusOf({
  t,
  concert,
  which,
}: {
  t: Words;
  concert: ListedConcert;
  which: OrganizerMusicEventList;
}) {
  const o = t.organizer;
  const paused = concert.offers.filter(
    (offer) => offer.offerStatus === "paused",
  ).length;
  const [tone, word]: [Tone, string] =
    concert.eventStatus === "cancelled"
      ? ["bad", t.concert.cancelled]
      : !concert.datePublished
        ? ["quiet", o.draft]
        : which === "past"
          ? ["quiet", o.over]
          : concert.eventStatus === "postponed"
            ? ["warning", t.concert.postponed]
            : paused
              ? ["warning", o.pausedTypes(paused)]
              : ["good", o.onSale];
  return <Status tone={tone}>{word}</Status>;
}
