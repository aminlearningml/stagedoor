import { Column, Columns } from "../../../components/columns.tsx";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { Status, type Tone } from "../../../components/status.tsx";
import { Table } from "../../../components/table.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { findFinance } from "../../../lib/organizer.ts";
import { words } from "../../../lib/words.ts";
import { Frame, moneyPath } from "../frame.tsx";
import { findWork, may } from "../work.ts";
import { AccountForm } from "./account-form.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.money.title,
});

const tones: Record<"open" | "complete" | "failed", Tone> = {
  open: "warning",
  complete: "good",
  failed: "bad",
};

export default async function MoneyPage({
  searchParams,
}: {
  searchParams: Promise<{ organizer?: string; after?: string }>;
}) {
  const { organizer, after } = await searchParams;
  const work = await findWork("/dashboard/money", organizer);
  const t = await words();
  const o = t.organizer.money;
  const { account, role } = work;
  const organizerId = role.organizer.id;
  const { organizerFinance: finance, balanceEntries: page } = may(
    role,
    "Payout.view",
  )
    ? await findFinance(organizerId, after)
    : {};
  if (!finance)
    return (
      <Frame t={t} work={work} section="money" title={o.title}>
        <p>{o.forbidden}</p>
      </Frame>
    );
  const { balances, payoutAccount, payouts } = finance;
  const entries = page?.entries ?? [];

  return (
    <Frame t={t} work={work} section="money" title={o.title}>
      <Columns>
        <Column isMain>
          {balances.length === 0 && <p>{o.nothing}</p>}
          {balances.map((one) => (
            <p key={one.priceCurrency}>
              <strong>
                {o.notPaid(t.price(one.totalInCents, one.priceCurrency))}
              </strong>
              <br />
              {o.ready(t.price(one.readyInCents, one.priceCurrency))}
            </p>
          ))}
          <p>{o.when}</p>
        </Column>
        <Column isMain>
          <h2>{o.account}</h2>
          {payoutAccount ? (
            <p>
              {o.endsIn(payoutAccount.holderName, payoutAccount.maskedNumber)}
            </p>
          ) : (
            <p>{o.noAccount}</p>
          )}
          {payoutAccount && isLater(payoutAccount.usableFrom) && (
            <Status tone="warning">
              {o.usableFrom}{" "}
              <LocalTime moment={payoutAccount.usableFrom} hasDay />
            </Status>
          )}
          {account.isShared ? (
            <Message>
              <p>{o.demo}</p>
            </Message>
          ) : (
            may(role, "PayoutAccount.edit") && (
              <NeedsScript
                otherwise={
                  <Message>
                    <p>{t.common.needsScript}</p>
                  </Message>
                }
              >
                <AccountForm
                  organizerId={organizerId}
                  hasOne={Boolean(payoutAccount)}
                />
              </NeedsScript>
            )
          )}
        </Column>
      </Columns>
      <h2>{o.payouts}</h2>
      {payouts.length === 0 ? (
        <p>{o.noPayouts}</p>
      ) : (
        <Table
          label={o.payouts}
          columns={[
            o.payoutColumns.date,
            o.payoutColumns.amount,
            o.payoutColumns.status,
          ]}
          rows={payouts.map((one) => ({
            id: one.id,
            cells: [
              <LocalTime key="date" moment={one.dateCreated} hasDay />,
              t.price(one.amountInCents, one.priceCurrency),
              <Status key="status" tone={tones[one.payoutStatus]}>
                {o[one.payoutStatus]}
              </Status>,
            ],
          }))}
        />
      )}
      <h2>{o.entries}</h2>
      {entries.length === 0 ? (
        <p>{o.noEntries}</p>
      ) : (
        <Table
          label={o.entries}
          columns={[
            o.entryColumns.what,
            o.entryColumns.concert,
            o.entryColumns.amount,
          ]}
          rows={entries.map((one) => ({
            id: one.id,
            cells: [
              <>
                <strong>{o.kinds[one.kind]}</strong>
                <br />
                <LocalTime moment={one.dateCreated} hasDay />
              </>,
              <TextLink
                key="concert"
                href={`/dashboard/concerts/${one.musicEvent.id}`}
              >
                {one.musicEvent.name}
              </TextLink>,
              t.price(one.amountInCents, one.priceCurrency),
            ],
          }))}
        />
      )}
      {page?.nextCursor && (
        <TextLink
          href={`${moneyPath(organizerId)}&after=${encodeURIComponent(page.nextCursor)}`}
        >
          {t.organizer.older}
        </TextLink>
      )}
    </Frame>
  );
}

const isLater = (moment: string): boolean => Date.parse(moment) > Date.now();
