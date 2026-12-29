import { Message } from "../../components/message.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { words } from "../../lib/words.ts";

export default async function NotFound() {
  const { organizer, common } = await words();
  return (
    <PageFrame title={common.notFound}>
      <Message>
        <p>{organizer.notFound}</p>
      </Message>
      <TextLink href="/dashboard">{organizer.concerts}</TextLink>
    </PageFrame>
  );
}
