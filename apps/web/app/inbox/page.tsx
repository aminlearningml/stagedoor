import type { ReactNode } from "react";
import { LocalTime } from "../../components/local-time.tsx";
import { Message } from "../../components/message.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { RowList } from "../../components/row-list.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { findEmails } from "../../lib/inbox.ts";
import { KeepFresh } from "../keep-fresh.tsx";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const metadata = { title: "Demo inbox" };

export default async function InboxPage() {
  return (
    <PageFrame title="Demo inbox">
      <Message>
        <p>This is a demo inbox. Nothing is sent to a real address.</p>
        <p>
          Tip: copy the link in an email and open it in a private window. That
          shows what the link is for.
        </p>
      </Message>
      {await list()}
      <KeepFresh />
    </PageFrame>
  );
}

async function list(): Promise<ReactNode> {
  let emails;
  try {
    emails = await findEmails();
  } catch {
    return (
      <p>We can&apos;t show your emails right now. Try again in a minute.</p>
    );
  }
  if (emails.length === 0)
    return <p>No emails yet. You get one after you pay for tickets.</p>;
  return (
    <RowList
      rows={emails.map((email) => ({
        id: email.id,
        label: <TextLink href={`/inbox/${email.id}`}>{email.subject}</TextLink>,
        value: <LocalTime moment={email.dateReceived} hasDay />,
      }))}
    />
  );
}
