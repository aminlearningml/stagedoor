"use client";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Form } from "../../../components/form.tsx";
import { LinkRow } from "../../../components/link-row.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { Status } from "../../../components/status.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import type { FoundAccount, FoundOrder } from "../../../lib/admin.ts";
import { sendChange } from "../../../lib/send-change.ts";
import { Refusal } from "../../dashboard/change-button.tsx";
import { useChange } from "../../use-change.ts";

/** Support types an address or an order number, and sees what there is. */
export function Search({ mayBlock }: { mayBlock: boolean }) {
  const t = useWords().admin.find;
  const [wanted, setWanted] = useState("");
  const { isPending, answer, change } = useChange();
  const find = (value: string) => {
    setWanted(value);
    change(() => sendChange("/api/admin/find", { wanted: value }));
  };

  return (
    <>
      <Form label={t.title} onSubmit={() => find(wanted)}>
        <TextField label={t.label} value={wanted} onChange={setWanted} />
        <LinkRow>
          <Button type="submit" isPending={isPending}>
            {t.find}
          </Button>
        </LinkRow>
      </Form>
      <Refusal answer={answer} area="admin" />
      {answer.account === null && <p>{t.noAccount}</p>}
      {answer.order === null && <p>{t.noOrder}</p>}
      {answer.account && (
        <Account
          key={answer.account.id}
          found={answer.account}
          mayBlock={mayBlock}
        />
      )}
      {answer.order && <Order found={answer.order} onAccount={find} />}
    </>
  );
}

function Account({
  found,
  mayBlock,
}: {
  found: FoundAccount;
  mayBlock: boolean;
}) {
  const t = useWords();
  const f = t.admin.find;
  const [isBlocked, setBlocked] = useState(found.isBlocked);
  const [isAsking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const { isPending, answer, change } = useChange();
  const send = () =>
    change(async () => {
      const result = await sendChange(
        `/api/admin/${isBlocked ? "unblock" : "block"}-user`,
        { id: found.id, reason },
      );
      if (result.code) return result;
      setBlocked(!isBlocked);
      setAsking(false);
      setReason("");
      return undefined;
    });
  const word = isBlocked ? f.unblock : f.block;

  return (
    <>
      <h2>{found.name}</h2>
      <p>
        {f.since(found.email, t.day(found.dateCreated, "Europe/Amsterdam"))}{" "}
        {found.organizer.length
          ? f.worksFor(found.organizer.map((one) => one.name).join(", "))
          : f.nobody}
      </p>
      <p>
        <Status tone={isBlocked ? "bad" : "good"}>
          {isBlocked ? f.blocked : f.canSignIn}
        </Status>
      </p>
      {mayBlock && isAsking && (
        <TextField label={t.admin.why} value={reason} onChange={setReason} />
      )}
      {mayBlock && (
        <LinkRow>
          <Button
            variant={isBlocked ? "secondary" : "danger"}
            isPending={isPending}
            onPress={isAsking ? send : () => setAsking(true)}
          >
            {word}
          </Button>
          {isAsking && (
            <Button variant="secondary" onPress={() => setAsking(false)}>
              {t.admin.back}
            </Button>
          )}
        </LinkRow>
      )}
      <Refusal answer={answer} area="admin" />
    </>
  );
}

function Order({
  found: { order, customerEmail, account },
  onAccount,
}: {
  found: FoundOrder;
  onAccount: (email: string) => void;
}) {
  const t = useWords();
  const f = t.admin.find;
  const items = order.orderedItem.map((item) => {
    const seats = item.seats
      .map((seat) => t.organizer.requests.seat(seat.rowName, seat.seatNumber))
      .join(", ");
    const what = t.organizer.orders.item(item.orderQuantity, item.name);
    return seats ? `${what} (${seats})` : what;
  });
  return (
    <>
      <h2>{f.order(order.id)}</h2>
      <RowList
        rows={[
          { label: f.rows.concert, value: order.musicEvent.name },
          { label: f.rows.tickets, value: items.join(", ") },
          { label: f.rows.customer, value: customerEmail ?? f.noCustomer },
          { label: f.rows.account, value: account?.email ?? f.noOwnAccount },
          {
            label: f.rows.status,
            value: f.statuses[order.orderStatus] ?? order.orderStatus,
          },
          {
            label: f.rows.total,
            value: t.price(order.totalInCents, order.priceCurrency),
          },
        ]}
      />
      {account && (
        <LinkRow>
          <Button variant="secondary" onPress={() => onAccount(account.email)}>
            {f.openAccount}
          </Button>
        </LinkRow>
      )}
    </>
  );
}
