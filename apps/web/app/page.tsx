import { ConcertCard, ConcertCards } from "../components/concert-card.tsx";
import { Message } from "../components/message.tsx";
import { PageFrame } from "../components/page-frame.tsx";
import { SearchField } from "../components/search-field.tsx";
import { SearchHero } from "../components/search-hero.tsx";
import { Status } from "../components/status.tsx";
import { TextLink } from "../components/text-link.tsx";
import {
  findConcerts,
  listAddress,
  longestSearch,
  type ConcertPage,
} from "../lib/concert-list.ts";
import { listLabel } from "../lib/concert-words.ts";
import { BackendRefused } from "../lib/backend.ts";
import { productName } from "../lib/product.ts";
import type { Words } from "../lib/texts/index.ts";
import { words } from "../lib/words.ts";

// Asked on every visit. lib/concert-list.ts decides what is kept, and how long.
export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export async function generateMetadata({ searchParams }: Props) {
  const search = first((await searchParams)["search"])?.trim();
  if (!search) return {};
  const { concerts } = await words();
  // The template of the layout doesn't reach its own page, so "demo" is written here.
  return { title: `${concerts.searchTitle(search)} · ${productName} demo` };
}

export default async function FrontPage({ searchParams }: Props) {
  const parameters = await searchParams;
  const search = first(parameters["search"])?.trim() ?? "";
  const after = first(parameters["after"]);
  const t = await words();
  return (
    <PageFrame
      width="wide"
      banner={
        <SearchHero title={t.concerts.title}>
          <SearchField
            action="/"
            name="search"
            label={t.concerts.searchLabel}
            value={search}
            submit={t.concerts.search}
            maxLength={longestSearch}
          />
        </SearchHero>
      }
    >
      {await results(t, search, after)}
    </PageFrame>
  );
}

async function results(t: Words, search: string, after: string | undefined) {
  const say = (sentence: string) => (
    <Message>
      <p>{sentence}</p>
      <TextLink href="/">{t.nav.allConcerts}</TextLink>
    </Message>
  );
  if (Array.from(search).length > longestSearch) {
    return say(t.concerts.tooLong);
  }
  let page: ConcertPage;
  try {
    page = await findConcerts(search, after);
  } catch (error) {
    // Such as a damaged link to a later page. Trying again wouldn't help.
    // Only for an address that holds something: a plain "/" is never at fault.
    const refused =
      error instanceof BackendRefused && error.code === "invalidInput";
    if (refused && (search || after)) {
      return say(t.concerts.unreadable);
    }
    return say(t.concerts.unavailable);
  }
  if (page.musicEvents.length === 0) {
    return say(search ? t.concerts.nothingFound(search) : t.concerts.noMore);
  }
  return (
    <>
      <ConcertCards>
        {page.musicEvents.map((concert) => (
          <Card key={concert.id} t={t} concert={concert} />
        ))}
      </ConcertCards>
      {page.nextCursor && (
        <TextLink href={listAddress(search, page.nextCursor)}>
          {t.concerts.later}
        </TextLink>
      )}
      {(search || after) && <TextLink href="/">{t.nav.allConcerts}</TextLink>}
    </>
  );
}

function Card({
  t,
  concert,
}: {
  t: Words;
  concert: ConcertPage["musicEvents"][number];
}) {
  const { location, lowPriceInCents, priceCurrency } = concert;
  const label = listLabel(t, concert);
  // The old date of a postponed concert is no longer its date.
  const date =
    concert.eventStatus === "postponed"
      ? t.concerts.newDateToCome
      : t.day(concert.startDate, location.timeZone);
  return (
    <ConcertCard
      href={`/concerts/${concert.id}`}
      seed={concert.id}
      name={concert.name}
      lines={[date, `${location.name}, ${location.addressLocality}`]}
      label={label && <Status tone={label.tone}>{label.words}</Status>}
      {...(lowPriceInCents != null &&
        priceCurrency && {
          price: t.concerts.from(t.price(lowPriceInCents, priceCurrency)),
        })}
    />
  );
}
