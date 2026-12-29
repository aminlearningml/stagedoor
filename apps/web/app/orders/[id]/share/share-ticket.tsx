"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../../components/button.tsx";
import { Choice } from "../../../../components/choice.tsx";
import { Form } from "../../../../components/form.tsx";
import { LocalTime } from "../../../../components/local-time.tsx";
import { Message } from "../../../../components/message.tsx";
import { Status } from "../../../../components/status.tsx";
import { TextField } from "../../../../components/text-field.tsx";
import { useWords } from "../../../../components/visitor.tsx";
import type { TicketInvitationKind } from "../../../../generated/graphql.ts";
import type { Order } from "../../../../lib/orders.ts";
import { sendChange } from "../../../../lib/send-change.ts";
import { NewLink } from "../../../new-link.tsx";
import { useChange } from "../../../use-change.ts";

type Ticket = Order["orderedItem"][number]["tickets"][number];

/** The new link, but not when it was used or taken back since, also in another tab. */
export const stillOpen = <Link extends { id: string }>(
  made: Link | undefined,
  { ticketStatus, invitation }: Pick<Ticket, "ticketStatus" | "invitation">,
): Link | undefined =>
  ticketStatus === "valid" &&
  invitation?.invitationStatus === "open" &&
  made?.id === invitation.id
    ? made
    : undefined;

/** Makes the link for a friend, shows it once, and takes it back. */
export function ShareTicket({
  ticket: { id, ticketStatus, invitation, isShareable },
  price,
}: {
  ticket: Ticket;
  /** What was paid for it, which is what a friend pays. */
  price: string;
}) {
  const { common, order, share } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<TicketInvitationKind>("paid");
  const [made, setMade] = useState<{
    id: string;
    name: string;
    code: string;
  }>();

  const make = () =>
    change(async () => {
      const next = await sendChange(`/api/tickets/${id}/share`, {
        kind,
        label,
      });
      if (next.linkCode && next.linkId)
        setMade({ id: next.linkId, name: label.trim(), code: next.linkCode });
      router.refresh();
      return next;
    });
  const takeBack = (invitationId: string) =>
    change(async () => {
      const next = await sendChange(
        `/api/ticket-links/${invitationId}/withdraw`,
      );
      router.refresh();
      return next;
    });

  const isOpen =
    ticketStatus === "valid" && invitation?.invitationStatus === "open";
  const shown = stillOpen(made, { ticketStatus, invitation });
  return (
    <>
      {shown && (
        <NewLink path="/tickets-for-you" name={shown.name} code={shown.code} />
      )}
      {isOpen && (
        <>
          <p>
            <Status tone="warning">
              {share.worksUntil}{" "}
              <LocalTime moment={invitation.expires} hasDay />
            </Status>
          </p>
          <p>{share.keeps}</p>
          {!shown && <p>{share.lost}</p>}
          <Button
            variant="secondary"
            isWide
            isPending={isPending}
            onPress={() => takeBack(invitation.id)}
          >
            {share.takeBack}
          </Button>
        </>
      )}
      {!isOpen && isShareable && (
        <Form label={share.title} onSubmit={make}>
          <TextField
            label={share.who}
            hint={share.whoHint}
            value={label}
            onChange={setLabel}
            error={answer.field === "label" ? share.label : undefined}
          />
          <Choice
            label={share.how}
            options={[
              { value: "paid", label: share.paid(price) },
              { value: "gift", label: share.gift },
            ]}
            value={kind}
            onChange={setKind}
          />
          <p>{share.keeps}</p>
          <Button type="submit" isWide isPending={isPending}>
            {share.make}
          </Button>
        </Form>
      )}
      {!isOpen && !isShareable && (
        <Message>
          <p>
            {ticketStatus === "shared"
              ? order.ticketShared(invitation?.label)
              : ticketStatus === "valid" && invitation
                ? share.payingNote(invitation.label)
                : share.nothing}
          </p>
        </Message>
      )}
      {answer.code && !answer.field && (
        <Message isAlert>
          <p>{share.refused[answer.code] ?? common.noAnswer}</p>
        </Message>
      )}
    </>
  );
}
