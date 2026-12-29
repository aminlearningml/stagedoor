import type { ReactNode } from "react";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { nameOf } from "../../../lib/email-address.ts";
import type { Order } from "../../../lib/orders.ts";
import type { Words } from "../../../lib/texts/index.ts";
import { KeepFresh } from "../../keep-fresh.tsx";
import { SendAgain } from "./send-again.tsx";

type Facts = NonNullable<Order["confirmation"]>;

/** What happened to the email about a paid order. The tickets never depend on it (RFC-003). */
export function Confirmation({
  t,
  orderId,
  confirmation,
  isAccount,
}: {
  t: Words;
  orderId: string;
  confirmation: Facts;
  /** The customer is an account, so the address is fixed. */
  isAccount: boolean;
}) {
  const { isResendable, messageStatus, toRecipient } = confirmation;
  const isOnItsWay =
    messageStatus === "queued" ||
    messageStatus === "sending" ||
    messageStatus === "sent";
  return (
    <section aria-label={t.confirmation.label}>
      {/* Read aloud when it changes, because the page updates itself. */}
      <div aria-live="polite">
        <Message>{news(t, confirmation, isAccount)}</Message>
      </div>
      {isOnItsWay && <KeepFresh everySeconds={5} />}
      {isResendable && (
        <NeedsScript
          otherwise={
            <Message>
              <p>{t.confirmation.needsScript}</p>
            </Message>
          }
        >
          <SendAgain
            orderId={orderId}
            currentName={nameOf(toRecipient)}
            isAccount={isAccount}
          />
        </NeedsScript>
      )}
    </section>
  );
}

function news(
  { confirmation: t }: Words,
  { isResendable, messageStatus, toRecipient }: Facts,
  isAccount: boolean,
): ReactNode {
  if (messageStatus === "delivered")
    return (
      <>
        <p>{t.delivered}</p>
        <TextLink href="/inbox">{t.openInbox}</TextLink>
      </>
    );
  if (messageStatus !== "bounced" && messageStatus !== "failed")
    return <p>{t.sending(toRecipient)}</p>;
  if (!isResendable) return <p>{t.gaveUp}</p>;
  if (messageStatus === "failed") return <p>{t.failed}</p>;
  return (
    <p>{isAccount ? t.bouncedAccount(toRecipient) : t.bounced(toRecipient)}</p>
  );
}
