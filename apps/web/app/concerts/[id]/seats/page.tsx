import { notFound } from "next/navigation";
import { Message } from "../../../../components/message.tsx";
import { NeedsScript } from "../../../../components/needs-script.tsx";
import { PageFrame } from "../../../../components/page-frame.tsx";
import { TextLink } from "../../../../components/text-link.tsx";
import { isForSale, isSeated } from "../../../../lib/concert-words.ts";
import { findConcert } from "../../../../lib/concert.ts";
import { findSeats } from "../../../../lib/seats.ts";
import { words } from "../../../../lib/words.ts";
import { KeepFresh } from "../../../keep-fresh.tsx";
import { ticketTypesOf } from "../ticket-types.tsx";
import { SeatChooser } from "./seat-chooser.tsx";

// Asked on every visit, because seats go fast.
export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).seats.title,
});

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SeatsPage({ params, searchParams }: Props) {
  const t = await words();
  const { id } = await params;
  const { part } = await searchParams;
  const found = await load(id, part);
  if (found === null) notFound();
  const say = (sentence: string) => (
    <PageFrame title={t.seats.title}>
      <Message>
        <p>{sentence}</p>
        <TextLink href={`/concerts/${id}`}>{t.seats.back}</TextLink>
      </Message>
    </PageFrame>
  );
  if (found === "unavailable") return say(t.concerts.unavailable);
  const { concert, offer, seats, takenIds } = found;
  if (!offer) return say(t.seats.noneForSale);
  return (
    <PageFrame
      width="wide"
      title={t.seats.title}
      above={
        <TextLink href={`/concerts/${concert.id}`}>{t.seats.back}</TextLink>
      }
    >
      <p>{concert.name}</p>
      <NeedsScript
        otherwise={
          <Message>
            <p>{t.choose.needsScript}</p>
          </Message>
        }
      >
        <SeatChooser
          concertId={concert.id}
          ticketTypes={ticketTypesOf(t, concert)}
          partId={offer.id}
          seats={seats}
          takenIds={takenIds}
        />
      </NeedsScript>
      <KeepFresh />
    </PageFrame>
  );
}

async function load(id: string, part: string | string[] | undefined) {
  try {
    const concert = await findConcert(id);
    if (!concert) return null;
    const seated = concert.offers.filter(
      (one) => isSeated(one) && isForSale(one),
    );
    const offer = seated.find((one) => one.id === part) ?? seated[0];
    const areaId = offer?.seatMapArea?.id;
    return {
      concert,
      offer,
      ...(areaId
        ? await findSeats(id, areaId)
        : { seats: [], takenIds: [] as string[] }),
    };
  } catch {
    return "unavailable" as const;
  }
}
