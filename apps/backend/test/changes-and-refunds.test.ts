// Cancelling, postponing and moving a concert, and money back (RFC-006, sections 8 to 10).
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { writeId } from "../src/ids.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let owner: string;
let staff: string;
let sharedOwner: string;
let stranger: string;
let support: string;
let admin: string;
const log = vi.spyOn(console, "log");

beforeAll(async () => {
  log.mockImplementation(() => {});
  office = await openBoxOffice();
  const elsewhere = await office.addOrganizer("Day Larks");
  const own = { isShared: false };
  owner = (await office.colleague("owner", office.organizerId, own)).token;
  staff = (await office.colleague("eventManager", office.organizerId, own))
    .token;
  sharedOwner = (await office.colleague("owner")).token;
  stranger = (await office.colleague("owner", elsewhere, own)).token;
  support = await office.stagedoor("support");
  admin = await office.stagedoor("admin");
});
beforeEach(() => {
  office.payments.refundsFail = false;
});
afterAll(() => office.close());

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

interface Money {
  id: string;
  orderStatus: string;
  refundOption: string;
  refundedInCents: number;
  lastChange: { kind: string; refundDeadlineDate: string | null } | null;
  refundRequests: {
    id: string;
    requestStatus: string;
    amountInCents: number;
    declineReason: string | null;
  }[];
  orderedItem: {
    tickets: { id: string; ticketStatus: string }[];
  }[];
  payment: {
    refunds: { reason: string; refundStatus: string; amountInCents: number }[];
  };
}

/** A published concert of a colleague, so it can change. */
async function concert({ startsIn = 30, places = 20 } = {}) {
  const creator = await office.colleague("owner");
  return office.concert([places], {
    musicEvent: { createdByUserId: creator.id, startDate: inDays(startsIn) },
  });
}
type Concert = Awaited<ReturnType<typeof concert>>;

async function buy(at: Concert, quantity = 3, { pay = true } = {}) {
  const guest = await office.guest();
  const { order } = await office.place(guest, at, [quantity]);
  const { id } = order!;
  if (pay) await office.pay(guest, id);
  const now = async () =>
    (await office.ask("money", guest, { id })).data!["order"] as Money;
  const tickets = pay
    ? (await now()).orderedItem[0]!.tickets.map((one) => one.id)
    : [];
  return { guest, id, tickets, now };
}
type Purchase = Awaited<ReturnType<typeof buy>>;

const ask = (buyer: Purchase, ticketIds: string[]) =>
  office.ask("requestRefund", buyer.guest, {
    input: { orderId: buyer.id, ticketIds, reason: "ill" },
  });
const requestOf = async (buyer: Purchase) =>
  (await buyer.now()).refundRequests[0]!;
const accept = (token: string | undefined, refundRequestId: string) =>
  office.ask("accept", token, { input: { refundRequestId } });
const decline = (token: string, refundRequestId: string, reason: string) =>
  office.ask("declineRequest", token, { input: { refundRequestId, reason } });
const review = (
  token: string,
  refundRequestId: string,
  isApproved: boolean,
  declineReason?: string,
) =>
  office.ask("review", token, {
    input: { refundRequestId, isApproved, declineReason },
  });
const cancel = (token: string | undefined, at: Concert, version = 1) =>
  office.ask("cancelConcert", token, {
    input: { musicEventId: at.id, version },
  });
const postpone = (token: string, at: Concert, version = 1) =>
  office.ask("postponeConcert", token, {
    input: { musicEventId: at.id, version },
  });
const move = (token: string, at: Concert, input: object, version = 1) =>
  office.ask("moveConcert", token, {
    input: {
      musicEventId: at.id,
      version,
      placeId: writeId("Place", office.placeId),
      startDate: inDays(60).toISOString(),
      ...input,
    },
  });

/** What the database holds of the money of a concert. */
async function money(at: Concert) {
  const { rows } = await office.sql.query(
    `select
       sum(p."amountInCents")::int as paid,
       sum(p."refundedInCents")::int as "toldBack",
       coalesce(sum((select sum("amountInCents") from "Refund" where "paymentId" = p.id)), 0)::int as refunds
     from "Payment" p join "Order" o on o.id = p."orderId"
     where o."musicEventId" = $1 and p."paymentStatus" = 'complete'`,
    [at.uuid],
  );
  return rows[0] as { paid: number; toldBack: number; refunds: number };
}

async function subjects(buyer: Purchase) {
  await office.sendDue();
  const { data } = await office.ask("messages", buyer.guest);
  return (data!["messages"] as { subject: string; text: string }[]).map(
    (one) => one.subject,
  );
}

describe("asking for money back", () => {
  it("waits for the organiser, and then gives back that ticket alone", async () => {
    const at = await concert();
    const ben = await buy(at);
    await ask(ben, [ben.tickets[0]!]);
    const { id } = await requestOf(ben);
    expect((await ben.now()).refundRequests[0]!.requestStatus).toBe("open");

    expect((await accept(owner, id)).code).toBeUndefined();
    await office.runJob();

    const order = await ben.now();
    expect(order).toMatchObject({
      orderStatus: "paid",
      refundedInCents: 1050,
      refundRequests: [{ requestStatus: "approved" }],
      payment: {
        refunds: [
          {
            reason: "requested",
            refundStatus: "complete",
            amountInCents: 1050,
          },
        ],
      },
    });
    expect(await at.left()).toEqual({ types: [18], pools: [18] });
    expect(await subjects(ben)).toContain("Your refund: Paper Lanterns");
    // Twice changes nothing.
    await accept(owner, id);
    expect((await ben.now()).refundedInCents).toBe(1050);
  });

  it("needs Stagedoor too when the request is late", async () => {
    const at = await concert({ startsIn: 6 });
    const ben = await buy(at);
    await ask(ben, ben.tickets);
    const { id } = await requestOf(ben);
    expect((await review(support, id, true)).code).toBe("waitingForOrganizer");
    await accept(owner, id);
    expect((await ben.now()).refundRequests[0]!.requestStatus).toBe("inReview");
    expect((await ben.now()).refundedInCents).toBe(0);
    expect((await review(owner, id, true)).code).toBe("forbidden");
    expect((await decline(owner, id, "Too late now")).code).toBe(
      "requestClosed",
    );

    await review(support, id, true);
    expect(await ben.now()).toMatchObject({
      orderStatus: "cancelled",
      refundedInCents: 3150,
    });
    expect((await review(admin, id, true)).code).toBeUndefined();
    expect((await review(admin, id, false, "Changed my mind")).code).toBe(
      "requestClosed",
    );
    expect((await money(at)).toldBack).toBe(3150);
  });

  it("is in time by the day of the request, and an admin's yes is Stagedoor's too", async () => {
    const soon = await concert({ startsIn: 6 });
    const late = await buy(soon);
    await ask(late, late.tickets);
    await accept(admin, (await requestOf(late)).id);
    expect((await requestOf(late)).requestStatus).toBe("approved");

    const at = await concert({ startsIn: 8 });
    const early = await buy(at);
    await ask(early, early.tickets);
    // The owner answers when only 6 days are left of the 8.
    await office.sql.query(
      `update "RefundRequest" set "dateCreated" = "dateCreated" - interval '2 days'`,
    );
    await office.sql.query(
      `update "MusicEvent" set "startDate" = now() + interval '6 days' where id = $1`,
      [at.uuid],
    );
    await accept(owner, (await requestOf(early)).id);
    expect((await requestOf(early)).requestStatus).toBe("approved");
  });

  it("can be declined by either, with a reason that the customer reads", async () => {
    const at = await concert({ startsIn: 3 });
    const ben = await buy(at);
    await ask(ben, ben.tickets);
    const first = (await requestOf(ben)).id;
    expect((await decline(owner, first, "no")).field).toBe("reason");
    await decline(owner, first, "We can't <b>help</b>");
    expect(await requestOf(ben)).toMatchObject({
      requestStatus: "declined",
      declineReason: "We can't <b>help</b>",
    });
    await ask(ben, [ben.tickets[0]!]);
    const second = (await requestOf(ben)).id;
    await accept(owner, second);
    expect((await review(support, second, false)).field).toBe("declineReason");
    await review(support, second, false, "Not this time");
    expect((await requestOf(ben)).requestStatus).toBe("declined");
    await subjects(ben);
    const texts = [...office.emails.accepted.values()];
    expect(
      texts.some((one) => one.text.includes("The organiser declined")),
    ).toBe(true);
    expect(texts.some((one) => one.text.includes("Stagedoor declined"))).toBe(
      true,
    );
    expect(texts.every((one) => !one.html.includes("<b>help"))).toBe(true);
  });

  it("replaces the request that waits, and stops after three that ended", async () => {
    const at = await concert();
    const ben = await buy(at);
    const withdraw = (refundRequestId: string) =>
      office.ask("withdraw", ben.guest, { input: { refundRequestId } });
    await ask(ben, [ben.tickets[0]!]);
    await ask(ben, [ben.tickets[0]!]);
    expect((await ben.now()).refundRequests).toHaveLength(1);
    for (const chosen of [1, 2, 0]) {
      await ask(ben, [ben.tickets[chosen]!]);
      const { id } = await requestOf(ben);
      await withdraw(id);
      expect((await withdraw(id)).code).toBeUndefined();
      expect((await accept(owner, id)).code).toBe("requestClosed");
    }
    expect((await ask(ben, ben.tickets)).code).toBe("requestLimit");
  });

  it("refuses what isn't a valid ticket of this order", async () => {
    const at = await concert();
    const ben = await buy(at);
    const other = await buy(at);
    for (const [ids, field] of [
      [[], "ticketIds"],
      [[ben.tickets[0]!, ben.tickets[0]!], "ticketIds.1"],
      [[ben.tickets[0]!, other.tickets[0]!], "ticketIds.1"],
    ] as const)
      expect((await ask(ben, [...ids])).field).toBe(field);
    expect((await ask({ ...ben, guest: other.guest }, ben.tickets)).code).toBe(
      "notFound",
    );
    const unpaid = await buy(at, 1, { pay: false });
    expect((await ask(unpaid, [ben.tickets[0]!])).code).toBe("orderClosed");
    const started = await concert();
    const late = await buy(started);
    await office.sql.query(
      `update "MusicEvent" set "startDate" = now() - interval '1 minute' where id = $1`,
      [started.uuid],
    );
    expect((await ask(late, late.tickets)).code).toBe("concertStarted");
    expect((await late.now()).refundOption).toBe("none");
  });

  it("never gives back more than was paid, however many ask at once", async () => {
    const at = await concert();
    const ben = await buy(at);
    await Promise.all(Array.from({ length: 20 }, () => ask(ben, ben.tickets)));
    const { id } = await requestOf(ben);
    await Promise.all([
      accept(owner, id),
      accept(admin, id),
      cancel(owner, at),
    ]);
    await Promise.all([office.handleChanges(), office.handleChanges()]);
    await office.handleChanges();
    await office.runJob();
    expect(await money(at)).toEqual({
      paid: 3150,
      toldBack: 3150,
      refunds: 3150,
    });
  });
});

describe("who may", () => {
  it("keeps every request and order to those who may see it", async () => {
    const at = await concert();
    const ben = await buy(at);
    await ask(ben, [ben.tickets[0]!]);
    const { id } = await requestOf(ben);
    const codes = async (token: string | undefined) => [
      (await accept(token, id)).code,
      (await cancel(token, at)).code,
    ];
    expect(await codes(undefined)).toEqual([
      "unauthenticated",
      "unauthenticated",
    ]);
    expect(await codes(stranger)).toEqual(["notFound", "notFound"]);
    expect(await codes(staff)).toEqual(["forbidden", "forbidden"]);
    expect(await codes(support)).toEqual(["forbidden", "forbidden"]);
    expect(await codes(sharedOwner)).toEqual([
      "sharedAccount",
      "sharedAccount",
    ]);
    expect((await review(sharedOwner, id, true)).code).toBe("forbidden");

    const orders = (token: string) =>
      office.ask("organizerOrders", token, { musicEventId: at.id });
    expect((await orders(staff)).code).toBe("forbidden");
    expect((await orders(support)).code).toBe("forbidden");
    expect((await orders(stranger)).code).toBe("notFound");
    const platform = await office.ask("platformRequests", owner);
    expect(platform.code).toBe("forbidden");
    const theirs = await office.ask("organizerRequests", stranger, {
      organizerId: writeId("Organization", office.organizerId),
    });
    expect(theirs.code).toBe("notFound");
    const refunds = await office.ask("eventRefunds", stranger, {
      musicEventId: at.id,
    });
    expect(refunds.data).toEqual({ musicEventRefunds: null });
    // Nothing of this changed anything.
    expect((await requestOf(ben)).requestStatus).toBe("open");
  });

  it("shows an organiser their orders without who the customer is", async () => {
    const at = await concert();
    const ben = await buy(at);
    await buy(at, 1, { pay: false });
    await ask(ben, [ben.tickets[0]!]);
    const { data } = await office.ask("organizerOrders", owner, {
      musicEventId: at.id,
    });
    const page = data!["organizerOrders"] as { orders: object[] };
    expect(page.orders).toMatchObject([
      { id: ben.id, validTicketCount: 3, refundRequests: [{}] },
    ]);
    const open = await office.ask("organizerRequests", owner, {
      organizerId: writeId("Organization", office.organizerId),
    });
    expect(JSON.stringify(open.data)).toContain(ben.id);
  });

  it("doesn't let an example or a draft change", async () => {
    const example = await office.concert([5]);
    expect((await cancel(owner, example)).code).toBe("exampleConcert");
    expect((await cancel(admin, example)).code).toBe("exampleConcert");
    const creator = await office.colleague("owner");
    const draft = await office.concert([5], {
      musicEvent: { createdByUserId: creator.id, datePublished: null },
    });
    expect((await cancel(owner, draft)).code).toBe("notPublished");
  });
});

describe("cancelling", () => {
  it("ends every order, and everybody gets their money back", async () => {
    const at = await concert();
    const paid = await buy(at);
    const held = await buy(at, 1, { pay: false });
    const part = await buy(at);
    await ask(part, [part.tickets[0]!]);
    await accept(owner, (await requestOf(part)).id);
    await ask(paid, [paid.tickets[0]!]);
    expect((await cancel(owner, at, 7)).code).toBe("changedMeanwhile");
    expect((await cancel(owner, at)).code).toBeUndefined();
    expect((await cancel(owner, at)).code).toBeUndefined();
    const guest = await office.guest();
    expect((await office.place(guest, at, [1])).code).toBe("notForSale");

    await office.handleChanges();
    await office.handleChanges();
    await office.runJob();

    expect((await held.now()).orderStatus).toBe("cancelled");
    expect(await paid.now()).toMatchObject({
      orderStatus: "cancelled",
      refundOption: "none",
      refundedInCents: 3150,
      refundRequests: [{ requestStatus: "approved" }],
    });
    expect(await money(at)).toEqual({
      paid: 6300,
      toldBack: 6300,
      refunds: 6300,
    });
    // The request that waited was approved with it: asking again changes nothing.
    expect((await ask(paid, [paid.tickets[0]!])).code).toBeUndefined();
    const { data } = await office.ask("eventRefunds", owner, {
      musicEventId: at.id,
    });
    expect(data!["musicEventRefunds"]).toMatchObject({
      waitingOrders: 0,
      openRefunds: 0,
      refundedInCents: 6300,
    });
    expect(await subjects(paid)).toContain("Cancelled: Paper Lanterns");
    expect(
      [...office.emails.accepted.values()].some((one) =>
        one.text.includes("You get €21.00 back"),
      ),
    ).toBe(true);
  });

  it("refunds a payment that succeeds after the cancellation", async () => {
    const at = await concert();
    const ben = await buy(at, 2, { pay: false });
    await office.pay(ben.guest, ben.id, "loseAnswer");
    await cancel(owner, at);
    await office.handleChanges();
    await office.waitAMinute();
    await office.runJob();
    expect(await ben.now()).toMatchObject({
      orderStatus: "cancelled",
      payment: {
        refunds: [{ reason: "eventCancelled", amountInCents: 2100 }],
      },
    });
    expect(await subjects(ben)).toContain("Cancelled: Paper Lanterns");
  });

  it("leaves nothing sold when people buy while it happens", async () => {
    const at = await concert({ places: 100 });
    const guests = await Promise.all(
      Array.from({ length: 50 }, () => office.guest()),
    );
    const buying = guests.map(async (guest) => {
      const { order } = await office.place(guest, at, [1]);
      if (order) await office.pay(guest, order.id);
    });
    await Promise.all([cancel(owner, at), ...buying]);
    await office.handleChanges();
    await office.runJob();
    const { rows } = await office.sql.query(
      `select
        (select count(*)::int from "Order" where "musicEventId" = $1 and "orderStatus" in ('paymentDue', 'paid')) as open,
        (select count(*)::int from "Ticket" t join "ReservationItem" i on i.id = t."reservationItemId"
          join "Stock" s on s.id = i."stockId" where s."musicEventId" = $1 and t."ticketStatus" = 'valid') as valid`,
      [at.uuid],
    );
    expect(rows[0]).toEqual({ open: 0, valid: 0 });
    const { paid, refunds } = await money(at);
    expect(refunds).toBe(paid ?? 0);
  });

  it("lets a failing refund not block the others", async () => {
    const at = await concert();
    const ben = await buy(at);
    office.payments.refundsFail = true;
    await cancel(owner, at);
    await office.handleChanges();
    await office.runJob();
    expect((await ben.now()).payment.refunds[0]!.refundStatus).toBe("failed");
    office.payments.refundsFail = false;
    await office.runJob();
    expect((await ben.now()).payment.refunds[0]!.refundStatus).toBe("complete");
  });
});

describe("postponing and moving", () => {
  it("gives money back at once until the deadline, and on request after it", async () => {
    const at = await concert();
    const ben = await buy(at);
    const moved = await move(owner, at, {});
    expect(moved.code).toBeUndefined();
    await office.handleChanges();
    await office.handleChanges();
    expect(await subjects(ben)).toEqual(
      expect.arrayContaining(["New date: Paper Lanterns"]),
    );
    expect(await ben.now()).toMatchObject({
      refundOption: "atOnce",
      lastChange: { kind: "rescheduled" },
    });

    await ask(ben, [ben.tickets[0]!]);
    await ask(ben, [ben.tickets[0]!]);
    expect(await ben.now()).toMatchObject({
      refundedInCents: 1050,
      payment: { refunds: [{ reason: "eventMoved" }] },
    });
    expect((await requestOf(ben)).requestStatus).toBe("approved");

    await office.sql.query(
      `update "MusicEventChange" set "refundDeadlineDate" = now() - interval '1 second'`,
    );
    expect((await ben.now()).refundOption).toBe("onRequest");
    // Who bought after the move bought the new date.
    expect((await (await buy(at)).now()).refundOption).toBe("onRequest");
  });

  it("tells who held tickets during the change, when they pay", async () => {
    const at = await concert();
    const ben = await buy(at, 1, { pay: false });
    await move(owner, at, {});
    await office.handleChanges();
    await office.pay(ben.guest, ben.id);
    await office.handleChanges();
    const all = await subjects(ben);
    expect(all.filter((one) => one.startsWith("New date"))).toHaveLength(1);
    expect((await ben.now()).refundOption).toBe("atOnce");
  });

  it("pauses the sale until there is a new date", async () => {
    const at = await concert();
    const ben = await buy(at);
    expect((await postpone(owner, at)).code).toBeUndefined();
    expect((await postpone(owner, at, 2)).code).toBeUndefined();
    await office.handleChanges();
    expect((await office.place(await office.guest(), at, [1])).code).toBe(
      "notForSale",
    );
    expect((await ben.now()).refundOption).toBe("atOnce");
    expect(await subjects(ben)).toContain("Postponed: Paper Lanterns");
    expect((await move(owner, at, {}, 2)).code).toBeUndefined();
    expect((await postpone(owner, at, 3)).code).toBe("alreadyMoved");
    await cancel(owner, at, 3);
    expect((await move(owner, at, {}, 4)).code).toBe("concertCancelled");
  });

  it("moves only to a time and place that work", async () => {
    const at = await concert();
    const { rows } = await office.sql.query<{ startDate: Date }>(
      `select "startDate" from "MusicEvent" where id = $1`,
      [at.uuid],
    );
    const startDate = rows[0]!.startDate.toISOString();
    for (const [input, field] of [
      [{ startDate: inDays(-1).toISOString() }, "startDate"],
      // Less than 48 hours of notice.
      [{ startDate: inDays(1.9).toISOString() }, "startDate"],
      [{ startDate, endDate: inDays(30.1).toISOString() }, "startDate"],
      [{ placeId: "ven_00000000000000000000000000000000" }, "placeId"],
      [{ doorTime: inDays(61).toISOString() }, "doorTime"],
    ] as const)
      expect((await move(owner, at, input)).field).toBe(field);
    expect(
      (
        await move(owner, await concert(), {
          startDate: inDays(2.1).toISOString(),
        })
      ).code,
    ).toBeUndefined();
    // What is so already changes nothing, whatever the version.
    const same = await move(owner, at, { startDate }, 9);
    expect(same.data!["moveMusicEvent"]).toMatchObject({ version: 1 });
  });
});

describe("after a move", () => {
  it("doesn't let an earlier request or its declines take the right away", async () => {
    const at = await concert();
    const ben = await buy(at);
    for (const ticket of [0, 1, 2]) {
      await ask(ben, [ben.tickets[ticket]!]);
      await decline(owner, (await requestOf(ben)).id, "Not possible");
    }
    const cleo = await buy(at);
    await ask(cleo, cleo.tickets);
    await move(owner, at, {});
    expect((await ask(ben, ben.tickets)).code).toBeUndefined();
    await ask(cleo, cleo.tickets);
    for (const buyer of [ben, cleo])
      expect(await buyer.now()).toMatchObject({
        orderStatus: "cancelled",
        refundedInCents: 3150,
      });
  });
});

describe("after a move", () => {
  it("doesn't let an earlier request or its declines take the right away", async () => {
    const at = await concert();
    const ben = await buy(at);
    for (const ticket of [0, 1, 2]) {
      await ask(ben, [ben.tickets[ticket]!]);
      await decline(owner, (await requestOf(ben)).id, "Not possible");
    }
    const cleo = await buy(at);
    await ask(cleo, cleo.tickets);
    await move(owner, at, {});
    expect((await ask(ben, ben.tickets)).code).toBeUndefined();
    await ask(cleo, cleo.tickets);
    for (const buyer of [ben, cleo])
      expect(await buyer.now()).toMatchObject({
        orderStatus: "cancelled",
        refundedInCents: 3150,
      });
  });
});
