import { ConcertList, ConcertRow } from "../components/concert-row.tsx";
import { Message } from "../components/message.tsx";
import { PageFrame } from "../components/page-frame.tsx";
import { SearchField } from "../components/search-field.tsx";
import { Status } from "../components/status.tsx";
import { TextLink } from "../components/text-link.tsx";
import {
  findConcerts,
  listAddress,
  longestSearch,
  type ConcertPage,
} from "../lib/concert-list.ts";
import { listLabel } from "../lib/concert-words.ts";
import { formatDay, formatPrice } from "../lib/format.ts";
import { BackendRefused } from "../lib/backend.ts";
import { productName } from "../lib/product.ts";

// Asked on every visit. lib/concert-list.ts decides what is kept, and how long.
export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export async function generateMetadata({ searchParams }: Props) {
  const search = first((await searchParams)["search"])?.trim();
  // The template of the layout doesn't reach its own page, so "demo" is written here.
  return search ? { title: `Search: ${search} · ${productName} demo` } : {};
}

export default async function FrontPage({ searchParams }: Props) {
  const parameters = await searchParams;
  const search = first(parameters["search"])?.trim() ?? "";
  const after = first(parameters["after"]);
  return (
    <PageFrame title="Concerts">
      <SearchField
        action="/"
        name="search"
        label="Name, artist, venue or city"
        value={search}
        submit="Search"
        maxLength={longestSearch}
      />
      {await results(search, after)}
    </PageFrame>
  );
}

async function results(search: string, after: string | undefined) {
  if (Array.from(search).length > longestSearch) {
    return say("That search is too long. Try fewer words.");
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
      return say("We can't read this address.");
    }
    return say("We can't show the concerts right now. Try again in a minute.");
  }
  if (page.musicEvents.length === 0) {
    return say(
      search
        ? `No concerts found for '${search}'. Check the spelling, or search for a city.`
        : "There are no more concerts.",
    );
  }
  return (
    <>
      <ConcertList>
        {page.musicEvents.map((concert) => (
          <Row key={concert.id} concert={concert} />
        ))}
      </ConcertList>
      {page.nextCursor && (
        <TextLink href={listAddress(search, page.nextCursor)}>
          Later concerts
        </TextLink>
      )}
      {(search || after) && <TextLink href="/">All concerts</TextLink>}
    </>
  );
}

const say = (words: string) => (
  <Message>
    <p>{words}</p>
    <TextLink href="/">All concerts</TextLink>
  </Message>
);

function Row({ concert }: { concert: ConcertPage["musicEvents"][number] }) {
  const { location, lowPriceInCents, priceCurrency } = concert;
  const label = listLabel(concert);
  // The old date of a postponed concert is no longer its date.
  const date =
    concert.eventStatus === "postponed"
      ? []
      : [formatDay(concert.startDate, location.timeZone)];
  return (
    <ConcertRow
      href={`/concerts/${concert.id}`}
      seed={concert.id}
      name={concert.name}
      lines={[...date, `${location.name}, ${location.addressLocality}`]}
      label={label && <Status tone={label.tone}>{label.words}</Status>}
      {...(lowPriceInCents != null &&
        priceCurrency && {
          price: `From ${formatPrice(lowPriceInCents, priceCurrency)}`,
        })}
    />
  );
}
