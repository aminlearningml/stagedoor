import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";

// The same for a wrong address and for the order of someone else.
export default function OrderNotFound() {
  return (
    <PageFrame title="Not found">
      <Message>
        <p>
          We can&apos;t find this order. You can only see it in the browser you
          ordered with, for 7 days.
        </p>
      </Message>
    </PageFrame>
  );
}
