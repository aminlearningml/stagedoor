import { Message } from "../components/message.tsx";
import { PageFrame } from "../components/page-frame.tsx";
import { TextLink } from "../components/text-link.tsx";

export const metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <PageFrame title="Not found">
      <Message>
        <p>We can&apos;t find this page.</p>
        <TextLink href="/">All concerts</TextLink>
      </Message>
    </PageFrame>
  );
}
