import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";

// The same for a wrong address and for the order of someone else.
export default function OrderNotFound() {
  return (
    <PageFrame title="Not found">
      <Message>
        <p>
          We can&apos;t find this order. Open it in the browser you ordered
          with, within 7 days, or with the link in your email.
        </p>
      </Message>
    </PageFrame>
  );
}
