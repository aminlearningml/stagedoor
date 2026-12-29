import { notFound } from "next/navigation";
import { EmailFrame } from "../../../components/email-frame.tsx";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { findEmail } from "../../../lib/inbox.ts";
import { words } from "../../../lib/words.ts";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).inbox.email,
});

type Props = { params: Promise<{ id: string }> };

export default async function EmailPage({ params }: Props) {
  const email = await load((await params).id);
  if (email === null) notFound();
  const { inbox } = await words();
  if (email === "unavailable")
    return (
      <PageFrame title={inbox.email}>
        <Message>
          <p>{inbox.oneUnavailable}</p>
        </Message>
        <TextLink href="/inbox">{inbox.all}</TextLink>
      </PageFrame>
    );
  return (
    <PageFrame title={email.subject}>
      <p>
        {inbox.to(email.toRecipient)}{" "}
        <LocalTime moment={email.dateReceived} hasDay />
      </p>
      <EmailFrame subject={email.subject} html={email.html} text={email.text} />
      <TextLink href="/inbox">{inbox.all}</TextLink>
    </PageFrame>
  );
}

async function load(id: string) {
  try {
    return await findEmail(id);
  } catch {
    return "unavailable" as const;
  }
}
