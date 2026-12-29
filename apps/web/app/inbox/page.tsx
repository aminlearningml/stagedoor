import type { ReactNode } from "react";
import { LocalTime } from "../../components/local-time.tsx";
import { Message } from "../../components/message.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { RowList } from "../../components/row-list.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { findEmails } from "../../lib/inbox.ts";
import { words } from "../../lib/words.ts";
import { KeepFresh } from "../keep-fresh.tsx";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).inbox.title,
});

export default async function InboxPage() {
  const { inbox } = await words();
  return (
    <PageFrame title={inbox.title}>
      <Message>
        <p>{inbox.what}</p>
        <p>{inbox.tip}</p>
      </Message>
      {await list()}
      <KeepFresh />
    </PageFrame>
  );
}

async function list(): Promise<ReactNode> {
  const { inbox } = await words();
  let emails;
  try {
    emails = await findEmails();
  } catch {
    return <p>{inbox.unavailable}</p>;
  }
  if (emails.length === 0) return <p>{inbox.empty}</p>;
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
