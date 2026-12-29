import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Tabs } from "../../../../components/tabs.tsx";
import { findOwnConcert, type OwnConcert } from "../../../../lib/organizer.ts";
import type { Words } from "../../../../lib/texts/index.ts";
import { Frame } from "../../frame.tsx";
import { findWork, may, requireAccount, type Work } from "../../work.ts";

export const concertPath = (id: string) => `/dashboard/concerts/${id}`;

/** A concert of the organiser of whoever looks, or the page that says there is none. */
export async function findPage(
  id: string,
  path = concertPath(id),
): Promise<{ work: Work; concert: OwnConcert }> {
  // Signs in first: without a session, the backend can't say whose concert it is.
  await requireAccount(path);
  const concert = await findOwnConcert(id);
  if (!concert) notFound();
  return { work: await findWork(path, concert.organizer.id), concert };
}

/** What a role needs for each tab, besides the sales. */
const needs = {
  orders: "MusicEvent.viewIncome",
  codes: "DiscountCode.edit",
  share: "TicketInvitation.edit",
};

/** The tabs of a published concert. */
export function ConcertFrame({
  t,
  work,
  concert,
  tab,
  aside,
  children,
}: {
  t: Words;
  work: Work;
  concert: OwnConcert;
  tab: "sales" | keyof typeof needs;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const o = t.organizer;
  const base = concertPath(concert.id);
  const path = {
    sales: base,
    orders: `${base}/orders`,
    codes: `${base}/codes`,
    share: `${base}/share`,
  };
  const tabs = (["sales", "orders", "codes", "share"] as const).filter(
    (one) => one === "sales" || may(work.role, needs[one]),
  );
  return (
    <Frame t={t} work={work} title={concert.name} aside={aside}>
      <p>
        {concert.eventStatus === "postponed"
          ? t.concerts.newDateToCome
          : t.moment(concert.startDate, concert.location.timeZone)}
        . {concert.location.name}, {concert.location.addressLocality}
      </p>
      {concert.datePublished && (
        <Tabs
          label={o.tabsLabel}
          current={path[tab]}
          tabs={tabs.map((one) => ({ href: path[one], name: o.tabs[one] }))}
        />
      )}
      {children}
    </Frame>
  );
}
