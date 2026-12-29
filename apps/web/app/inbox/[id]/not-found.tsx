import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { TextLink } from "../../../components/text-link.tsx";

// The same for a wrong address and for the email of someone else.
export default function EmailNotFound() {
  return (
    <PageFrame title="Not found">
      <Message>
        <p>
          We can&apos;t find this email. You can only see it in the browser you
          ordered with, for 7 days.
        </p>
      </Message>
      <TextLink href="/inbox">All emails</TextLink>
    </PageFrame>
  );
}
