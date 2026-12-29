import { LinkRow } from "../../../../../components/link-row.tsx";
import { LocalTime } from "../../../../../components/local-time.tsx";
import { Message } from "../../../../../components/message.tsx";
import { NeedsScript } from "../../../../../components/needs-script.tsx";
import { Status } from "../../../../../components/status.tsx";
import { Table } from "../../../../../components/table.tsx";
import { TextLink } from "../../../../../components/text-link.tsx";
import { seatWords } from "../../../../../lib/order-words.ts";
import { findSharing } from "../../../../../lib/organizer.ts";
import { findSeats } from "../../../../../lib/seats.ts";
import { words } from "../../../../../lib/words.ts";
import { ChangeButton } from "../../../change-button.tsx";
import { may } from "../../../work.ts";
import { ConcertFrame, concertPath, findPage } from "../concert-frame.tsx";
import { LimitForm } from "./limit-form.tsx";
import { ShareForm } from "./share-form.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.tabs.share,
});

export default async function ShareTicketsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { type } = await searchParams;
  const { work, concert } = await findPage(id, `${concertPath(id)}/share`);
  const t = await words();
  const o = t.organizer.share;
  const sharing =
    may(work.role, "TicketInvitation.edit") && !work.account.isShared
      ? await findSharing(concert.id)
      : null;
  if (!sharing)
    return (
      <ConcertFrame t={t} work={work} concert={concert} tab="share">
        <Message>
          <p>{work.account.isShared ? o.demo : o.forbidden}</p>
          {work.account.isShared && (
            <TextLink href="/sign-up">{t.organizer.createAccount}</TextLink>
          )}
        </Message>
      </ConcertFrame>
    );

  const { ticketLimit, ticketsShared, invitations } = sharing;
  const isClosed =
    !concert.datePublished ||
    concert.hasStarted ||
    concert.eventStatus === "cancelled";
  const offers = concert.offers.filter(
    (one) => one.offerStatus !== "withdrawn",
  );
  const offer = offers.find((one) => one.id === type) ?? offers[0];
  const room = ticketLimit - ticketsShared;
  const canShare = !isClosed && room > 0 && offer;
  // A standing area has no seats to choose.
  const area = offer?.seatMapArea;
  const plan =
    canShare && area?.kind === "seated"
      ? await findSeats(concert.id, area.id)
      : undefined;

  const statusOf = (one: (typeof invitations)[number]) => {
    switch (one.invitationStatus) {
      case "open":
        return (
          <Status tone="warning">
            {o.openUntil} <LocalTime moment={one.expires} hasDay />
          </Status>
        );
      case "accepted":
        return <Status tone="good">{o.used}</Status>;
      default:
        return <Status tone="quiet">{o[one.invitationStatus]}</Status>;
    }
  };

  return (
    <ConcertFrame t={t} work={work} concert={concert} tab="share">
      {isClosed ? (
        <Message>
          <p>{o.closed}</p>
        </Message>
      ) : (
        <NeedsScript
          otherwise={
            <Message>
              <p>{t.common.needsScript}</p>
            </Message>
          }
        >
          <LimitForm
            musicEventId={concert.id}
            ticketLimit={ticketLimit}
            ticketsShared={ticketsShared}
          />
          <h2>{o.newTitle}</h2>
          {!canShare && <p>{ticketLimit === 0 ? o.chooseFirst : o.full}</p>}
          <ShareForm
            path={`${concertPath(concert.id)}/share`}
            offers={offers.map((one) => ({
              id: one.id,
              name: one.name,
              priceInCents: one.customerPriceInCents,
            }))}
            offerId={canShare ? canShare.id : undefined}
            priceCurrency={concert.priceCurrency}
            most={Math.min(4, room)}
            plan={plan}
            closedIds={invitations
              .filter((one) => one.invitationStatus !== "open")
              .map((one) => one.id)}
          />
        </NeedsScript>
      )}
      <h2>{o.links}</h2>
      {invitations.length === 0 ? (
        <p>{o.none}</p>
      ) : (
        <Table
          label={o.links}
          columns={[
            o.columns.for,
            o.columns.tickets,
            o.columns.pays,
            o.columns.status,
          ]}
          rows={invitations.map((one) => {
            const sold = offers.find((each) => each.name === one.offerName);
            const seats = seatWords(t, one.seats);
            return {
              id: one.id,
              cells: [
                <strong key="for">{one.label}</strong>,
                [
                  t.organizer.orders.item(one.ticketCount, one.offerName),
                  ...(seats ? [seats] : []),
                ].join(", "),
                one.kind === "gift" || !sold
                  ? o.gift
                  : t.price(
                      sold.customerPriceInCents * one.ticketCount,
                      concert.priceCurrency,
                    ),
                <LinkRow key="status">
                  {statusOf(one)}
                  {one.invitationStatus === "open" && (
                    <NeedsScript>
                      <ChangeButton
                        change="withdraw-link"
                        body={{ ticketInvitationId: one.id }}
                        label={o.takeBackOf(one.label)}
                      >
                        {o.takeBack}
                      </ChangeButton>
                    </NeedsScript>
                  )}
                </LinkRow>,
              ],
            };
          })}
        />
      )}
    </ConcertFrame>
  );
}
