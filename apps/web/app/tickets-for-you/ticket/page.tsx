import { ConcertDrawing } from "../../../components/concert-drawing.tsx";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { ticketsLink } from "../../../lib/links.ts";
import { seatWords } from "../../../lib/order-words.ts";
import { findAccount } from "../../../lib/session.ts";
import { words } from "../../../lib/words.ts";
import { TakeTickets } from "./take-tickets.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).forYou.title,
});

/** What someone with a link to tickets can have, before they decide. */
export default async function TicketsForYouPage() {
  const t = await words();
  const loaded = await load();
  if (loaded === null || loaded === "unavailable")
    return (
      <PageFrame title={t.forYou.title}>
        <Message>
          <p>{loaded ? t.forYou.unavailable : t.forYou.dead}</p>
        </Message>
      </PageFrame>
    );
  const { found, mark, accountEmail } = loaded;
  const { musicEvent, kind, ticketCount, seats } = found;
  const { name, timeZone, addressLocality } = musicEvent.location;
  const isGift = kind === "gift";
  const seat = seatWords(t, seats);
  const tickets = `${ticketCount} × ${found.offerName}`;
  return (
    <PageFrame
      title={t.forYou.canHave(ticketCount, musicEvent.name)}
      banner={<ConcertDrawing seed={musicEvent.id} size="banner" />}
      above={
        <p>
          <Status tone="warning">
            {t.forYou.until} <LocalTime moment={found.expires} hasDay />
          </Status>
        </p>
      }
    >
      <RowList
        rows={[
          {
            label: t.concert.date,
            value: (
              <span>
                {musicEvent.eventStatus === "postponed"
                  ? t.concerts.newDateToCome
                  : t.moment(musicEvent.startDate, timeZone)}
              </span>
            ),
          },
          {
            label: t.concert.venue,
            value: (
              <span>
                {name}, {addressLocality}
              </span>
            ),
          },
          {
            label: t.forYou.ticket,
            value: <span>{seat ? `${tickets}. ${seat}` : tickets}</span>,
          },
          {
            label: t.forYou.youPay,
            value: (
              <strong>
                {isGift
                  ? t.forYou.free
                  : t.price(found.totalInCents, found.priceCurrency)}
              </strong>
            ),
          },
        ]}
      />
      <NeedsScript
        otherwise={
          <Message>
            <p>{t.common.needsScript}</p>
          </Message>
        }
      >
        <TakeTickets
          mark={mark}
          isGift={isGift}
          ticketCount={ticketCount}
          accountEmail={accountEmail}
          // Made up, and the same after a refresh.
          suggestedName={`guest-${mark.slice(0, 4)}`}
        />
      </NeedsScript>
      <TextLink href={`/concerts/${musicEvent.id}`}>
        {t.order.toConcert}
      </TextLink>
    </PageFrame>
  );
}

async function load() {
  try {
    const link = await ticketsLink.look();
    if (!link) return null;
    const account = await findAccount();
    // A shared demo account buys nothing: then the guest of this browser takes the tickets.
    const accountEmail = account && !account.isShared ? account.email : null;
    return { ...link, accountEmail };
  } catch {
    return "unavailable" as const;
  }
}
