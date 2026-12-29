import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { TextLink } from "../../../components/text-link.tsx";

// The same for a wrong address and for a concert that isn't published yet.
export default function ConcertNotFound() {
  return (
    <PageFrame title="Not found">
      <Message>
        <p>We can&apos;t find this concert.</p>
        <TextLink href="/">All concerts</TextLink>
      </Message>
    </PageFrame>
  );
}
