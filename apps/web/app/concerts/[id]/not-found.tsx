import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { words } from "../../../lib/words.ts";

// The same for a wrong address and for a concert that isn't published yet.
export default async function ConcertNotFound() {
  const { common, concert, nav } = await words();
  return (
    <PageFrame title={common.notFound}>
      <Message>
        <p>{concert.notFound}</p>
        <TextLink href="/">{nav.allConcerts}</TextLink>
      </Message>
    </PageFrame>
  );
}
