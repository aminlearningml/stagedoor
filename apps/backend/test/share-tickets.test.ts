// A customer shares a ticket that they bought, to pay or as a gift (RFC-007, section 11).
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readId, writeId } from "../src/ids.ts";
import { saveTerms } from "../src/modules/billing/index.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
const log = vi.spyOn(console, "log");

beforeAll(async () => {
  log.mockImplementation(() => {});
  office = await openBoxOffice();
});
afterAll(() => office.close());

type Query = Parameters<typeof office.ask>[0];

const data = async <Result>(
  query: Query,
  token: string | undefined,
  variables: object = {},
): Promise<Result> => {
  const answer = await office.ask(query, token, variables);
  expect(answer.code).toBeUndefined();
  return Object.values(answer.data!)[0] as Result;
};
const code = async (query: Query, token: string | undefined, input: object) =>
  (await office.ask(query, token, { input })).code;

interface Ticket {
  id: string;
  ticketStatus: string;
  isShareable: boolean;
  invitation: { invitationStatus: string } | null;
}
interface Order {
  id: string;
  orderStatus: string;
  totalInCents: number;
  refundOption: string;
}

/** 10.50 and our fee of 4% and 0.99. */
const net = 1050;
const paid = 1050 + 141;

/** Ben has paid for two tickets of a concert of a new organiser. */
async function bought() {
  const organizer = await office.addOrganizer("Sharers");
  const owner = await office.colleague("owner", organizer, {
    isShared: false,
  });
  const at = await office.concert([20], {
    musicEvent: { organizerId: organizer, createdByUserId: owner.id },
  });
  await saveTerms(office.db, {
    musicEventId: at.uuid,
    organizerId: organizer,
    priceCurrency: "EUR",
  });
  const ben = await office.guest();
  const placed = (await office.place(ben, at, [2])).order!;
  await office.pay(ben, placed.id);
  const tickets = await ticketsOf(ben, placed.id);
  return {
    at,
    ben,
    orderId: placed.id,
    tickets,
    owner: owner.token,
    organizerId: writeId("Organization", organizer),
  };
}
type Bought = Awaited<ReturnType<typeof bought>>;

const orderOf = async (token: string, id: string) =>
  data<{ orderStatus: string; orderedItem: { tickets: Ticket[] }[] }>(
    "ticketLinks",
    token,
    { id },
  );
const ticketsOf = async (token: string, id: string) =>
  (await orderOf(token, id)).orderedItem.flatMap((line) => line.tickets);

const share = (token: string, ticketId: string, kind = "paid") =>
  office.ask("shareTicket", token, {
    input: { ticketId, kind, label: "Noa" },
  });
const link = async (of: Bought, kind = "paid", position = 0) => {
  const answer = await share(of.ben, of.tickets[position]!.id, kind);
  expect(answer.code).toBeUndefined();
  return answer.data!["shareTicket"] as {
    code: string;
    invitation: { id: string };
  };
};
const take = (token: string, linkCode: string, email?: string) =>
  office.ask("take", token, { input: { code: linkCode, email } });
const takenBy = async (token: string, linkCode: string, email?: string) => {
  const answer = await take(token, linkCode, email);
  expect(answer.code).toBeUndefined();
  return answer.data!["acceptTicketInvitation"] as Order;
};
const ask = (token: string, orderId: string, ticketId: string) =>
  office.ask("requestRefund", token, {
    input: { orderId, ticketIds: [ticketId], reason: "ill" },
  });
const cancel = async (of: Bought) => {
  const { version } = (await office.asOrganizer(of.owner, of.at.id))!;
  expect(
    await code("cancelConcert", of.owner, {
      musicEventId: of.at.id,
      version,
    }),
  ).toBeUndefined();
  await office.handleChanges();
};

/** What went back, per order, and why. */
async function refunds(of: Bought) {
  const { rows } = await office.sql.query(
    `select o."totalInCents" as of, r.reason, r."amountInCents" as amount
     from "Refund" r join "Payment" p on p.id = r."paymentId"
     join "Order" o on o.id = p."orderId"
     where o."musicEventId" = $1 order by r.id`,
    [of.at.uuid],
  );
  return rows as { of: number; reason: string; amount: number }[];
}
async function balance(of: Bought) {
  const { rows } = await office.sql.query(
    `select kind, "amountInCents" as amount from "BalanceEntry"
     where "musicEventId" = $1 order by id`,
    [of.at.uuid],
  );
  return rows.map((row) => `${row.kind} ${row.amount}`).toSorted();
}
const mails = async () => {
  for (const id of office.requested) await office.sendNow(id);
  return [...office.emails.accepted.values()];
};
const counts = async (of: Bought) =>
  (await office.asOrganizer(of.owner, of.at.id))!.sales;

/** What the tickets say about sharing. It must be what shareTicket does. */
const shareable = async (token: string, id: string) =>
  (await ticketsOf(token, id)).map((one) => one.isShareable);

describe("whether a ticket can be shared", () => {
  it("is no with an open link, for the friend, and after it moved", async () => {
    const of = await bought();
    expect(await shareable(of.ben, of.orderId)).toEqual([true, true]);
    const { code: linkCode, invitation } = await link(of, "gift");
    expect(await shareable(of.ben, of.orderId)).toEqual([false, true]);
    await data("withdrawLink", of.ben, {
      input: { ticketInvitationId: invitation.id },
    });
    expect(await shareable(of.ben, of.orderId)).toEqual([true, true]);
    expect((await take(await office.guest(), linkCode)).code).toBe(
      "linkExpired",
    );
    const noa = await office.guest();
    const next = await link(of, "gift");
    const made = await takenBy(noa, next.code, "noa@example.com");
    expect(await shareable(noa, made.id)).toEqual([false]);
    expect(await shareable(of.ben, of.orderId)).toEqual([false, true]);
  });

  it("is no while a friend pays or money is asked back", async () => {
    const of = await bought();
    const { code: linkCode } = await link(of);
    await takenBy(await office.guest(), linkCode);
    expect(await shareable(of.ben, of.orderId)).toEqual([false, true]);
    expect(
      (await ask(of.ben, of.orderId, of.tickets[1]!.id)).code,
    ).toBeUndefined();
    expect(await shareable(of.ben, of.orderId)).toEqual([false, false]);
  });

  it("is yes again when a link is past its time, and no after a cancellation", async () => {
    const of = await bought();
    const { invitation } = await link(of);
    await office.sql.query(
      `update "TicketInvitation" set expires = now() - interval '1 minute'
       where id = $1`,
      [readId("TicketInvitation", invitation.id)],
    );
    expect(await shareable(of.ben, of.orderId)).toEqual([true, true]);
    // The job hasn't closed the old one yet.
    await link(of);
    await cancel(of);
    expect(await shareable(of.ben, of.orderId)).toEqual([false, false]);
  });

  it("is no while the organiser is blocked, as shareTicket says", async () => {
    const of = await bought();
    await office.sql.query(
      `update "Organization" set "organizationStatus" = 'suspended'
       where id = $1`,
      [readId("Organization", of.organizerId)],
    );
    expect(await shareable(of.ben, of.orderId)).toEqual([false, false]);
    expect((await share(of.ben, of.tickets[0]!.id)).code).toBe(
      "organizerBlocked",
    );
  });
});

describe("a gift", () => {
  it("moves the ticket to the friend, and no money or place changes", async () => {
    const of = await bought();
    const before = await counts(of);
    const { code: linkCode } = await link(of, "gift");
    expect(await ticketsOf(of.ben, of.orderId)).toMatchObject([
      { invitation: { invitationStatus: "open", kind: "gift" } },
      { invitation: null },
    ]);
    expect(
      await data("linkedTickets", undefined, { code: linkCode }),
    ).toMatchObject({ kind: "gift", ticketCount: 1, totalInCents: 0 });
    expect((await take(of.ben, linkCode)).code).toBe("notShareable");

    const noa = await office.guest();
    const made = await takenBy(noa, linkCode, "noa@example.com");
    expect(made).toMatchObject({
      orderStatus: "paid",
      totalInCents: 0,
      refundOption: "onRequest",
    });
    expect((await takenBy(noa, linkCode)).id).toBe(made.id);
    expect((await take(await office.guest(), linkCode)).code).toBe(
      "linkExpired",
    );
    expect(await ticketsOf(of.ben, of.orderId)).toMatchObject([
      { ticketStatus: "shared" },
      { ticketStatus: "valid" },
    ]);
    expect(await ticketsOf(noa, made.id)).toMatchObject([
      { ticketStatus: "valid", invitation: null },
    ]);
    expect(await counts(of)).toEqual(before);
    expect(await of.at.mismatches()).toEqual([]);
    expect(await refunds(of)).toEqual([]);
    expect((await mails()).map((one) => one.subject)).toContain(
      "Your friend has the ticket: Paper Lanterns",
    );
    // Nobody shares it again.
    const [own] = await ticketsOf(noa, made.id);
    expect((await share(noa, own!.id)).code).toBe("notShareable");
    expect((await share(of.ben, of.tickets[0]!.id)).code).toBe("notShareable");
    expect((await share(noa, of.tickets[1]!.id)).code).toBe("notFound");
  });

  it("gives the money to who paid when the friend returns it", async () => {
    const of = await bought();
    const { code: linkCode } = await link(of, "gift");
    const noa = await office.guest();
    const made = await takenBy(noa, linkCode, "noa@example.com");
    const [own] = await ticketsOf(noa, made.id);
    expect((await ask(noa, made.id, own!.id)).code).toBeUndefined();
    const waiting = await data<{
      refundRequests: { request: { id: string } }[];
    }>("organizerRequests", of.owner, { organizerId: of.organizerId });
    expect(
      await code("accept", of.owner, {
        refundRequestId: waiting.refundRequests[0]!.request.id,
      }),
    ).toBeUndefined();
    // Only the price: the fee stays, as when Ben asks.
    expect(await refunds(of)).toEqual([
      { of: 2 * paid, reason: "requested", amount: net },
    ]);
    expect(await balance(of)).toEqual([`refund -${net}`, `sale ${2 * net}`]);
    expect((await orderOf(noa, made.id)).orderStatus).toBe("cancelled");
    expect((await orderOf(of.ben, of.orderId)).orderStatus).toBe("paid");
    expect((await counts(of)).sold).toBe(1);
    expect((await mails()).map((one) => one.text).join()).toContain(
      "The ticket that you gave away was returned. You get €10.50 back.",
    );
    // His other ticket goes back too: then nothing is left of his order.
    expect(
      (await ask(of.ben, of.orderId, of.tickets[1]!.id)).code,
    ).toBeUndefined();
    const last = await data<{
      refundRequests: { request: { id: string } }[];
    }>("organizerRequests", of.owner, { organizerId: of.organizerId });
    await code("accept", of.owner, {
      refundRequestId: last.refundRequests[0]!.request.id,
    });
    expect((await orderOf(of.ben, of.orderId)).orderStatus).toBe("cancelled");
  });

  it("gives everything back to who paid after a cancellation", async () => {
    const of = await bought();
    const noa = await office.guest();
    const made = await takenBy(
      noa,
      (await link(of, "gift")).code,
      "noa@example.com",
    );
    const open = await link(of, "gift", 1);
    await cancel(of);
    expect(await refunds(of)).toEqual([
      { of: 2 * paid, reason: "eventCancelled", amount: paid },
      { of: 2 * paid, reason: "eventCancelled", amount: paid },
    ]);
    // The costs of his payment count once.
    expect(await balance(of)).toEqual([
      "paymentCost -32",
      `refund -${net}`,
      `refund -${net}`,
      `sale ${2 * net}`,
    ]);
    expect((await orderOf(noa, made.id)).orderStatus).toBe("cancelled");
    expect((await orderOf(of.ben, of.orderId)).orderStatus).toBe("cancelled");
    expect((await take(await office.guest(), open.code)).code).toBe(
      "linkExpired",
    );
  });
});

describe("a friend who pays", () => {
  it("gets the ticket, and the customer gets their money back", async () => {
    const of = await bought();
    const before = await counts(of);
    const { code: linkCode, invitation } = await link(of);
    const noa = await office.guest();
    expect((await take(noa, linkCode, "noa@example.com")).code).toBe(
      "invalidInput",
    );
    const made = await takenBy(noa, linkCode);
    expect(made).toMatchObject({
      orderStatus: "paymentDue",
      totalInCents: paid,
    });
    // Ben keeps it while she pays.
    expect((await ticketsOf(of.ben, of.orderId))[0]!.ticketStatus).toBe(
      "valid",
    );
    expect((await ask(of.ben, of.orderId, of.tickets[0]!.id)).code).toBe(
      "ticketShared",
    );
    expect((await share(of.ben, of.tickets[0]!.id)).code).toBe("notShareable");
    expect(
      await code("withdrawLink", of.ben, {
        ticketInvitationId: invitation.id,
      }),
    ).toBe("linkUsed");
    expect(await counts(of)).toEqual(before);

    await office.pay(noa, made.id);
    expect(await ticketsOf(of.ben, of.orderId)).toMatchObject([
      { ticketStatus: "shared" },
      { ticketStatus: "valid" },
    ]);
    expect(await ticketsOf(noa, made.id)).toMatchObject([
      { ticketStatus: "valid" },
    ]);
    expect(await refunds(of)).toEqual([
      { of: 2 * paid, reason: "ticketShared", amount: paid },
    ]);
    expect(await balance(of)).toEqual([
      `refund -${net}`,
      `sale ${net}`,
      `sale ${2 * net}`,
    ]);
    expect(await counts(of)).toEqual(before);
    expect(await of.at.mismatches()).toEqual([]);
    expect((await mails()).map((one) => one.text).join()).toContain(
      "They paid for it, so you get €11.91 back.",
    );

    await cancel(of);
    expect((await refunds(of)).slice(1)).toEqual([
      { of: 2 * paid, reason: "eventCancelled", amount: paid },
      { of: paid, reason: "eventCancelled", amount: paid },
    ]);
    // As without sharing: the organiser carries the costs of the first payment, once.
    expect(
      (await balance(of)).filter((one) => one.startsWith("paymentCost")),
    ).toEqual(["paymentCost -32"]);
  });

  it("who lets go leaves the ticket where it was", async () => {
    const of = await bought();
    const before = await counts(of);
    const first = await link(of);
    const noa = await office.guest();
    const made = await takenBy(noa, first.code);
    expect(await code("cancel", noa, { orderId: made.id })).toBeUndefined();
    expect(await counts(of)).toEqual(before);
    expect(await of.at.mismatches()).toEqual([]);

    const again = await link(of);
    expect(
      await code("withdrawLink", of.ben, {
        ticketInvitationId: again.invitation.id,
      }),
    ).toBeUndefined();
    expect((await take(noa, again.code)).code).toBe("linkExpired");
    // Asking money back ends a link that waits.
    const third = await link(of);
    expect(
      (await ask(of.ben, of.orderId, of.tickets[0]!.id)).code,
    ).toBeUndefined();
    expect((await take(noa, third.code)).code).toBe("linkExpired");
    expect((await share(of.ben, of.tickets[0]!.id)).code).toBe("notShareable");
  });

  it("who pays after a cancellation gets their money back", async () => {
    const of = await bought();
    const noa = await office.guest();
    const made = await takenBy(noa, (await link(of)).code);
    await cancel(of);
    expect((await office.pay(noa, made.id)).code).toBe("orderClosed");
    expect(await refunds(of)).toEqual([
      { of: 2 * paid, reason: "eventCancelled", amount: 2 * paid },
    ]);
    expect(await counts(of)).toMatchObject({ sold: 0, held: 0, left: 20 });
  });
});

describe("after a move", () => {
  it("shows the giver's money with the fee, also for a numbered seat", async () => {
    const of = await bought();
    const noa = await office.guest();
    const made = await takenBy(
      noa,
      (await link(of, "gift")).code,
      "noa@example.com",
    );
    const { version } = (await office.asOrganizer(of.owner, of.at.id))!;
    expect(
      await code("moveConcert", of.owner, {
        musicEventId: of.at.id,
        version,
        placeId: writeId("Place", office.placeId),
        startDate: new Date(Date.now() + 60 * 86_400_000).toISOString(),
      }),
    ).toBeUndefined();
    await office.handleChanges();
    const [own] = await ticketsOf(noa, made.id);
    const answer = await ask(noa, made.id, own!.id);
    expect(answer.code).toBeUndefined();
    expect(answer.data!["requestRefund"]).toMatchObject({
      refundRequests: [{ requestStatus: "approved", amountInCents: paid }],
    });
    expect(await refunds(of)).toEqual([
      { of: 2 * paid, reason: "eventMoved", amount: paid },
    ]);
  });
});

describe("the emails and the link of the customer", () => {
  it("sends those about a shared ticket to the corrected address too", async () => {
    const of = await bought();
    const noa = await office.guest();
    const made = await takenBy(
      noa,
      (await link(of, "gift")).code,
      "noa@example.com",
    );
    const [own] = await ticketsOf(noa, made.id);
    await ask(noa, made.id, own!.id);
    const waiting = await data<{
      refundRequests: { request: { id: string } }[];
    }>("organizerRequests", of.owner, { organizerId: of.organizerId });
    await code("accept", of.owner, {
      refundRequestId: waiting.refundRequests[0]!.request.id,
    });
    // Ben's confirmation bounced, while the two other emails still wait.
    await office.sql.query(
      `update "Message" m set "messageStatus" = 'bounced', "dateSent" = now(), "nextAttemptDate" = null
       from "Notification" n, "Order" o
       where n.id = m."notificationId" and n.template = 'orderPaid'
         and o.id = n."subjectId" and o."musicEventId" = $1 and o."totalInCents" > 0`,
      [of.at.uuid],
    );
    expect(
      await code("resend", of.ben, {
        orderId: of.orderId,
        email: "right@example.com",
      }),
    ).toBeUndefined();
    const { rows } = await office.sql.query(
      `select n.template, m."toRecipient" from "Message" m
       join "Notification" n on n.id = m."notificationId"
       where n.template in ('ticketShared', 'giftRefunded')
         and n."recipientUserId" = (select "customerId" from "Order"
           where "musicEventId" = $1 and "totalInCents" > 0)
       order by n.template`,
      [of.at.uuid],
    );
    expect(rows).toEqual([
      { template: "giftRefunded", toRecipient: "right@example.com" },
      { template: "ticketShared", toRecipient: "right@example.com" },
    ]);
  });

  it("names no amount while a gift still has to come back", async () => {
    const of = await bought();
    const noa = await office.guest();
    const made = await takenBy(
      noa,
      (await link(of, "gift")).code,
      "noa@example.com",
    );
    await mails();
    // Someone is busy with Noa's order, so the job leaves it for its next run.
    const busy = new pg.Client({ connectionString: office.url });
    await busy.connect();
    await busy.query("begin");
    await busy.query(
      `select 1 from "Order" where "musicEventId" = $1 and "totalInCents" = 0 for update`,
      [of.at.uuid],
    );
    const before = office.emails.accepted.size;
    await cancel(of);
    const early = (await mails()).slice(before).map((one) => one.text);
    expect(early).toHaveLength(1);
    expect(early[0]).toContain("Your money comes back.");
    expect(early[0]).not.toContain("€");
    await busy.query("rollback");
    await busy.end();
    await office.handleChanges();
    expect((await orderOf(noa, made.id)).orderStatus).toBe("cancelled");
  });

  it("is still theirs to see after they sign up", async () => {
    const of = await bought();
    await link(of);
    const { token } = await data<{ token: string }>("signUp", of.ben, {
      input: {
        name: "Ben",
        email: `ben-${crypto.randomUUID()}@example.com`,
        passphrase: "a long enough passphrase",
        addsGuestOrders: true,
      },
    });
    expect((await ticketsOf(token, of.orderId))[0]).toMatchObject({
      invitation: { invitationStatus: "open" },
    });
  });
});
