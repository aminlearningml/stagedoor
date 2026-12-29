import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { words } from "../../../lib/words.ts";

// The same for a wrong address and for the email of someone else.
export default async function EmailNotFound() {
  const { common, inbox } = await words();
  return (
    <PageFrame title={common.notFound}>
      <Message>
        <p>{inbox.notFound}</p>
      </Message>
      <TextLink href="/inbox">{inbox.all}</TextLink>
    </PageFrame>
  );
}
