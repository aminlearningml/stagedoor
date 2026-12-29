import { ButtonLink } from "../../../../components/button.tsx";
import { LinkRow } from "../../../../components/link-row.tsx";
import { Message } from "../../../../components/message.tsx";
import { NeedsScript } from "../../../../components/needs-script.tsx";
import { RowList } from "../../../../components/row-list.tsx";
import { Status, type Tone } from "../../../../components/status.tsx";
import { Table } from "../../../../components/table.tsx";
import { TextLink } from "../../../../components/text-link.tsx";
import { findRefunds, type OwnConcert } from "../../../../lib/organizer.ts";
import type { Words } from "../../../../lib/texts/index.ts";
import { words } from "../../../../lib/words.ts";
import { CopyLink } from "../../../copy-link.tsx";
import { ChangeButton } from "../../change-button.tsx";
import { concertsPath } from "../../frame.tsx";
import { may, type Work } from "../../work.ts";
import { ConcertFrame, concertPath, findPage } from "./concert-frame.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.concerts,
});

export default async function SalesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { work, concert } = await findPage((await params).id);
  const t = await words();
  const o = t.organizer;
  const isDraft = !concert.datePublished;
  const canChange =
    concert.isCancellable || concert.isPostponable || concert.isMovable;
  const count = (value: number) =>
    new Intl.NumberFormat(t.locale).format(value);
  const { sales } = concert;
  const refunds =
    !isDraft && may(work.role, "MusicEvent.viewIncome")
      ? await findRefunds(concert.id)
      : null;

  return (
    <ConcertFrame
      t={t}
      work={work}
      concert={concert}
      tab="sales"
      aside={
        !isDraft &&
        canChange && (
          <ButtonLink
            href={`${concertPath(concert.id)}/change`}
            variant="secondary"
          >
            {o.moveOrCancel}
          </ButtonLink>
        )
      }
    >
      {concert.eventStatus === "cancelled" && (
        <Status tone="bad">{t.concert.cancelled}</Status>
      )}
      {concert.eventStatus === "postponed" && (
        <Status tone="warning">{t.concert.postponedLong}</Status>
      )}
      {concert.isExample && (
        <Message>
          <p>{o.example}</p>
        </Message>
      )}
      {concert.expires && (
        <p>
          {o.disappears(t.moment(concert.expires, concert.location.timeZone))}
        </p>
      )}
      {isDraft ? (
        <Draft t={t} work={work} concert={concert} />
      ) : (
        <>
          <p>
            <strong>
              {o.soldTickets(count(sales.sold), count(sales.capacity))}
            </strong>{" "}
            {o.summary(count(sales.held), count(sales.left))}{" "}
            {sales.incomeInCents !== null &&
              sales.incomeInCents !== undefined &&
              o.yourIncome(t.price(sales.incomeInCents, concert.priceCurrency))}
          </p>
          <h2>{o.linkTitle}</h2>
          <TextLink href={`/concerts/${concert.id}`}>{o.openPage}</TextLink>
          <NeedsScript>
            <LinkRow>
              <CopyLink path={`/concerts/${concert.id}`} />
            </LinkRow>
          </NeedsScript>
        </>
      )}
      <h2>{o.types}</h2>
      <Types t={t} work={work} concert={concert} />
      {refunds &&
        (refunds.waitingOrders > 0 ||
          refunds.openRefunds > 0 ||
          refunds.completeRefunds > 0) && (
          <>
            <h2>{o.refunds.title}</h2>
            <RowList
              rows={[
                refunds.waitingOrders > 0 &&
                  o.refunds.waiting(refunds.waitingOrders),
                refunds.openRefunds > 0 && o.refunds.open(refunds.openRefunds),
                o.refunds.done(
                  refunds.completeRefunds,
                  t.price(refunds.refundedInCents, refunds.priceCurrency),
                ),
              ]
                .filter((line) => line !== false)
                .map((line) => ({ label: line, value: null }))}
            />
          </>
        )}
    </ConcertFrame>
  );
}

function Draft({
  t,
  work,
  concert,
}: {
  t: Words;
  work: Work;
  concert: OwnConcert;
}) {
  const o = t.organizer;
  if (concert.isExample) return null;
  const body = { musicEventId: concert.id, version: concert.version };
  return (
    <>
      <p>{o.draftNote}</p>
      <NeedsScript>
        <LinkRow>
          {may(work.role, "MusicEvent.publish") && (
            <ChangeButton
              change="publish"
              body={body}
              variant="primary"
              sure={{ question: o.publishSure, yes: o.publishYes }}
            >
              {o.publish}
            </ChangeButton>
          )}
          {may(work.role, "MusicEvent.edit") && (
            <>
              <ButtonLink
                href={`${concertPath(concert.id)}/edit`}
                variant="secondary"
              >
                {o.edit}
              </ButtonLink>
              <ChangeButton
                change="delete"
                body={body}
                variant="danger"
                sure={{ question: o.removeSure, yes: o.removeYes }}
                then={`${concertsPath(concert.organizer.id)}&list=draft`}
              >
                {o.remove}
              </ChangeButton>
            </>
          )}
        </LinkRow>
      </NeedsScript>
      {!may(work.role, "MusicEvent.publish") && <p>{o.ownerPublishes}</p>}
    </>
  );
}

function Types({
  t,
  work,
  concert,
}: {
  t: Words;
  work: Work;
  concert: OwnConcert;
}) {
  const o = t.organizer;
  if (concert.offers.length === 0) return <p>{o.noTypes}</p>;
  const isDraft = !concert.datePublished;
  const canPause =
    !isDraft &&
    !concert.isExample &&
    !concert.hasStarted &&
    concert.eventStatus !== "cancelled" &&
    may(work.role, "Offer.pause");
  const count = (value: number) =>
    new Intl.NumberFormat(t.locale).format(value);
  return (
    <Table
      label={o.types}
      columns={[
        o.typeColumns.type,
        o.typeColumns.pays,
        o.typeColumns.sold,
        o.typeColumns.held,
        o.typeColumns.left,
        o.typeColumns.sale,
      ]}
      rows={concert.offers.map((offer) => ({
        id: offer.id,
        cells: [
          offer.seatMapArea
            ? `${offer.name}, ${offer.seatMapArea.name}`
            : offer.name,
          t.price(offer.customerPriceInCents, concert.priceCurrency),
          count(offer.sales.sold),
          count(offer.sales.held),
          count(offer.sales.left),
          <LinkRow key="sale">
            {isDraft ? (
              <Status tone="quiet">{o.draft}</Status>
            ) : (
              <SaleStatus t={t} offer={offer} />
            )}
            {canPause && offer.offerStatus !== "withdrawn" && (
              <NeedsScript>
                {offer.offerStatus === "paused" ? (
                  <ChangeButton
                    change="resume"
                    body={{ offerId: offer.id }}
                    label={o.resumeType(offer.name)}
                  >
                    {o.resume}
                  </ChangeButton>
                ) : (
                  <ChangeButton
                    change="pause"
                    body={{ offerId: offer.id }}
                    label={o.pauseType(offer.name)}
                  >
                    {o.pause}
                  </ChangeButton>
                )}
              </NeedsScript>
            )}
          </LinkRow>,
        ],
      }))}
    />
  );
}

function SaleStatus({
  t,
  offer,
}: {
  t: Words;
  offer: OwnConcert["offers"][number];
}) {
  const s = t.organizer.saleStatus;
  const [tone, word]: [Tone, string] =
    offer.offerStatus === "withdrawn"
      ? ["quiet", s.withdrawn]
      : offer.offerStatus === "paused"
        ? ["warning", s.paused]
        : offer.availability === "saleEnded"
          ? ["quiet", s.saleEnded]
          : offer.availability === "soldOut"
            ? ["bad", s.soldOut]
            : offer.availability === "onSaleLater"
              ? ["quiet", s.onSaleLater]
              : ["good", s.onSale];
  return <Status tone={tone}>{word}</Status>;
}
