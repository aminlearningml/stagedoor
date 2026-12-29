import type { ReactNode } from "react";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { nameOf } from "../../../lib/email-address.ts";
import type { Order } from "../../../lib/orders.ts";
import { KeepFresh } from "../../keep-fresh.tsx";
import { SendAgain } from "./send-again.tsx";

/** What happened to the email about a paid order. The tickets never depend on it (RFC-003). */
export function Confirmation({
  orderId,
  confirmation,
}: {
  orderId: string;
  confirmation: NonNullable<Order["confirmation"]>;
}) {
  const { isResendable, messageStatus, toRecipient } = confirmation;
  const isOnItsWay =
    messageStatus === "queued" ||
    messageStatus === "sending" ||
    messageStatus === "sent";
  return (
    <section aria-label="Your confirmation">
      {/* Read aloud when it changes, because the page updates itself. */}
      <div aria-live="polite">
        <Message>{news(confirmation)}</Message>
      </div>
      {isOnItsWay && <KeepFresh everySeconds={5} />}
      {isResendable && (
        <NeedsScript
          otherwise={
            <Message>
              <p>Turn on JavaScript to send it again.</p>
            </Message>
          }
        >
          <SendAgain orderId={orderId} currentName={nameOf(toRecipient)} />
        </NeedsScript>
      )}
    </section>
  );
}

function news({
  isResendable,
  messageStatus,
  toRecipient,
}: NonNullable<Order["confirmation"]>): ReactNode {
  if (messageStatus === "delivered")
    return (
      <>
        <p>Your confirmation is in the demo inbox.</p>
        <TextLink href="/inbox">Open the demo inbox</TextLink>
      </>
    );
  if (messageStatus !== "bounced" && messageStatus !== "failed")
    return <p>We&apos;re sending your confirmation to {toRecipient}.</p>;
  if (!isResendable)
    return (
      <p>
        We couldn&apos;t deliver your confirmation. You can always find your
        tickets here.
      </p>
    );
  if (messageStatus === "failed")
    return <p>We couldn&apos;t send your confirmation. Send it again.</p>;
  return (
    <p>
      We couldn&apos;t deliver your confirmation to {toRecipient}. Correct the
      address and send it again.
    </p>
  );
}
