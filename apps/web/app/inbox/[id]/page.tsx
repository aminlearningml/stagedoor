import { notFound } from "next/navigation";
import { EmailFrame } from "../../../components/email-frame.tsx";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { findEmail } from "../../../lib/inbox.ts";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const metadata = { title: "Email" };

type Props = { params: Promise<{ id: string }> };

export default async function EmailPage({ params }: Props) {
  const email = await load((await params).id);
  if (email === null) notFound();
  if (email === "unavailable")
    return (
      <PageFrame title="Email">
        <Message>
          <p>We can&apos;t show this email right now. Try again in a minute.</p>
        </Message>
        <TextLink href="/inbox">All emails</TextLink>
      </PageFrame>
    );
  return (
    <PageFrame title={email.subject}>
      <p>
        To {email.toRecipient}, <LocalTime moment={email.dateReceived} hasDay />
      </p>
      <EmailFrame subject={email.subject} html={email.html} text={email.text} />
      <TextLink href="/inbox">All emails</TextLink>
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
