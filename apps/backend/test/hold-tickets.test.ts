import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startJobs } from "../src/jobs.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  office = await openBoxOffice();
});
afterAll(() => office.close());

const many = <Value>(count: number, make: (index: number) => Value) =>
  Array.from({ length: count }, (_, index) => make(index));

const guests = (count: number) =>
  Promise.all(many(count, () => office.guest()));

/** A request with only these headers, for what `ask` doesn't show. */
const send = (id: string, variables: object, headers: Record<string, string>) =>
  fetch(office.api, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ id, variables }),
  });

describe("placing an order", () => {
  it("holds the tickets for 10 minutes, for the price of that moment", async () => {
    const concert = await office.concert([5, 5]);
    const { order, code } = await office.place(
      await office.guest(),
      concert,
      [2, 1],
    );
    expect(code).toBeUndefined();
    expect(order).toMatchObject({
      orderStatus: "paymentDue",
      ticketCount: 3,
      totalInCents: 4200,
      total: "42.00",
      priceCurrency: "EUR",
      isLate: false,
      musicEvent: { id: concert.id, name: "Paper Lanterns" },
      orderedItem: [
        { name: "Type 1", orderQuantity: 2, price: "10.50" },
        { name: "Type 2", orderQuantity: 1, price: "21.00" },
      ],
    });
    const minutes = (Date.parse(order!.expires) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(9.9);
    expect(minutes).toBeLessThan(10.1);
    expect(await concert.left()).toEqual({ types: [3, 4], pools: [3, 4] });
  });

  it.each([
    ["no tickets", []],
    ["11 tickets of two types", [6, 5]],
    ["a negative number", [3, -1]],
  ])("refuses %s", async (_what, quantities) => {
    const concert = await office.concert([20, 20]);
    const { code } = await office.place(
      await office.guest(),
      concert,
      quantities,
    );
    expect(code).toBe("invalidInput");
    expect((await concert.left()).types).toEqual([20, 20]);
  });

  it("takes exactly 10 tickets, of one type or of two together", async () => {
    const concert = await office.concert([20, 20]);
    const [one, other] = (await guests(2)) as [string, string];
    expect((await office.place(one, concert, [10])).order?.ticketCount).toBe(
      10,
    );
    expect((await office.place(other, concert, [4, 6])).order).toMatchObject({
      ticketCount: 10,
      totalInCents: 4 * 1050 + 6 * 2100,
    });
    expect((await concert.left()).types).toEqual([6, 14]);
  });

  it("refuses a ticket type that is named twice", async () => {
    const concert = await office.concert([5]);
    const [offer] = concert.offers as [string];
    const twice = { ...concert, offers: [offer, offer] };
    const { code } = await office.place(await office.guest(), twice, [1, 1]);
    expect(code).toBe("invalidInput");
    expect((await concert.left()).types).toEqual([5]);
  });

  it("leaves no order behind when it is sold out", async () => {
    const concert = await office.concert([1]);
    const guest = await office.guest();
    expect((await office.place(guest, concert, [2])).code).toBe("soldOut");
    const open = await office.ask("open", guest, { musicEventId: concert.id });
    expect(open).toMatchObject({ order: null, code: undefined });
    expect((await office.ask("orders", guest)).orders?.orders).toEqual([]);
  });

  it("keeps the price, also when the ticket type becomes more expensive", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [2]);
    await office.sql.query(
      `update "Offer" set "priceInCents" = 9900 where "musicEventId" = $1`,
      [concert.uuid],
    );
    const later = await office.ask("order", guest, { id: order!.id });
    expect(later.order).toMatchObject({
      totalInCents: 2100,
      orderedItem: [{ orderQuantity: 2, price: "10.50" }],
    });
  });

  it("holds nothing when one of two types has too few left", async () => {
    const concert = await office.concert([5, 1]);
    const guest = await office.guest();
    const key = randomUUID();
    expect((await office.place(guest, concert, [2, 2], key)).code).toBe(
      "soldOut",
    );
    expect(await concert.left()).toEqual({ types: [5, 1], pools: [5, 1] });
    // The key is free again, so the guest can choose fewer.
    expect((await office.place(guest, concert, [2, 1], key)).code).toBe(
      undefined,
    );
  });

  const yesterday = new Date(Date.now() - 86_400_000);
  const tomorrow = new Date(Date.now() + 86_400_000);
  it.each([
    ["whose sale hasn't started", { offer: { validFrom: tomorrow } }],
    ["whose sale has ended", { offer: { validThrough: new Date() } }],
    ["that is paused", { offer: { offerStatus: "paused" as const } }],
    ["that is withdrawn", { offer: { offerStatus: "withdrawn" as const } }],
    ["of a past concert", { musicEvent: { startDate: yesterday } }],
    [
      "of a cancelled concert",
      { musicEvent: { eventStatus: "cancelled" as const } },
    ],
    [
      "of a postponed concert",
      { musicEvent: { eventStatus: "postponed" as const } },
    ],
  ])("refuses a type %s", async (_what, options) => {
    const concert = await office.concert([5], options);
    const { code } = await office.place(await office.guest(), concert, [1]);
    expect(code).toBe("notForSale");
    expect((await concert.left()).types).toEqual([5]);
  });

  it("doesn't find a hidden concert, or a type of another concert", async () => {
    const guest = await office.guest();
    const hidden = await office.concert([5], {
      musicEvent: { datePublished: null },
    });
    expect((await office.place(guest, hidden, [1])).code).toBe("notFound");
    const [one, other] = [await office.concert([5]), await office.concert([5])];
    const mixed = { ...one, offers: other.offers };
    expect((await office.place(guest, mixed, [1])).code).toBe("notFound");
  });

  it("allows one unpaid order per guest per concert", async () => {
    const [one, other] = [await office.concert([5]), await office.concert([5])];
    const guest = await office.guest();
    const first = await office.place(guest, one, [1]);
    expect((await office.place(guest, one, [1])).code).toBe("alreadyHolding");
    expect((await office.place(guest, other, [1])).code).toBeUndefined();
    const open = await office.ask("open", guest, { musicEventId: one.id });
    expect(open.order?.id).toBe(first.order?.id);
  });

  it("holds once when a guest starts many orders for the last tickets at once", async () => {
    const concert = await office.concert([2]);
    const guest = await office.guest();
    const answers = await Promise.all(
      many(10, () => office.place(guest, concert, [2])),
    );
    const codes = answers.map((answer) => answer.code);
    expect(codes.filter((code) => code === undefined)).toHaveLength(1);
    expect(codes.filter((code) => code === "alreadyHolding")).toHaveLength(9);
    expect(await concert.left()).toEqual({ types: [0], pools: [0] });
    expect(await concert.mismatches()).toEqual([]);
  });
});

describe("a request that makes no sense", () => {
  it.each([
    ["an empty key", { idempotencyKey: "" }],
    ["a short key", { idempotencyKey: "x".repeat(15) }],
    ["a long key", { idempotencyKey: "x".repeat(101) }],
    [
      "a key with a strange character",
      { idempotencyKey: "x".repeat(16) + "é" },
    ],
    ["none of a ticket type", { orderQuantity: 0 }],
  ])("is refused with %s", async (_what, wrong) => {
    const concert = await office.concert([5]);
    const { idempotencyKey, orderQuantity } = {
      idempotencyKey: randomUUID(),
      orderQuantity: 1,
      ...wrong,
    };
    const { code } = await office.ask("place", await office.guest(), {
      input: {
        idempotencyKey,
        musicEventId: concert.id,
        orderedItem: [{ offerId: concert.offers[0], orderQuantity }],
      },
    });
    expect(code).toBe("invalidInput");
    expect((await concert.left()).types).toEqual([5]);
  });

  it.each([{ first: 0 }, { first: 51 }, { after: "made-up" }])(
    "is refused for a list with %o",
    async (variables) => {
      const { code } = await office.ask(
        "orders",
        await office.guest(),
        variables,
      );
      expect(code).toBe("invalidInput");
    },
  );
});

describe("a retry", () => {
  it("gets the same order, also when the sale has ended since", async () => {
    const concert = await office.concert([5, 5]);
    const guest = await office.guest();
    const key = randomUUID();
    const first = await office.place(guest, concert, [1, 1], key);
    await office.sql.query(
      `update "Offer" set "offerStatus" = 'paused' where "musicEventId" = $1`,
      [concert.uuid],
    );
    const again = await office.place(guest, concert, [1, 1], key);
    expect(again.order).toEqual(first.order);
    expect((await concert.left()).types).toEqual([4, 4]);
  });

  it("is refused with other tickets", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const key = randomUUID();
    await office.place(guest, concert, [1], key);
    expect((await office.place(guest, concert, [2], key)).code).toBe(
      "keyReused",
    );
  });

  it("is refused for another concert", async () => {
    const [one, other] = [await office.concert([5]), await office.concert([5])];
    const guest = await office.guest();
    const key = randomUUID();
    await office.place(guest, one, [1], key);
    expect((await office.place(guest, other, [1], key)).code).toBe("keyReused");
    expect((await other.left()).types).toEqual([5]);
  });

  it("gets the same order when it names the ticket types in another order", async () => {
    const concert = await office.concert([5, 5]);
    const guest = await office.guest();
    const key = randomUUID();
    const first = await office.place(guest, concert, [1, 2], key);
    const reversed = { ...concert, offers: concert.offers.toReversed() };
    const again = await office.place(guest, reversed, [2, 1], key);
    expect(again.order).toEqual(first.order);
    expect((await concert.left()).types).toEqual([4, 3]);
  });

  it.each(["cancelled", "expired"])(
    "gets its order as it is now when that is %s, and holds nothing",
    async (orderStatus) => {
      const concert = await office.concert([5]);
      const guest = await office.guest();
      const key = randomUUID();
      const { order } = await office.place(guest, concert, [2], key);
      if (orderStatus === "cancelled") await office.cancel(guest, order!.id);
      else {
        await office.timeIsUp(concert);
        await office.runJob();
      }
      const again = await office.place(guest, concert, [2], key);
      expect(again.order).toMatchObject({ id: order!.id, orderStatus });
      expect((await concert.left()).types).toEqual([5]);
      // A new checkout has a new key, and holds again.
      const next = await office.place(guest, concert, [2]);
      expect(next.order).toMatchObject({ orderStatus: "paymentDue" });
      expect(next.order?.id).not.toBe(order!.id);
    },
  );

  it("never holds twice or hears that it is sold out, 20 times at once", async () => {
    const concert = await office.concert([2]);
    const guest = await office.guest();
    const key = randomUUID();
    const answers = await Promise.all(
      many(20, () => office.place(guest, concert, [2], key)),
    );
    expect(answers.map((answer) => answer.code)).toEqual(
      many(20, () => undefined),
    );
    expect(new Set(answers.map((answer) => answer.order?.id)).size).toBe(1);
    expect((await concert.left()).types).toEqual([0]);
  });

  it("with the key of another guest is an order of its own", async () => {
    const concert = await office.concert([5]);
    const [one, other] = (await guests(2)) as [string, string];
    const key = randomUUID();
    const first = await office.place(one, concert, [1], key);
    const second = await office.place(other, concert, [1], key);
    expect(second.code).toBeUndefined();
    expect(second.order?.id).not.toBe(first.order?.id);
  });
});

describe("many guests at once", () => {
  it("never get more tickets than there are", async () => {
    const concert = await office.concert([10]);
    const answers = await Promise.all(
      (await guests(50)).map((guest) => office.place(guest, concert, [1])),
    );
    const codes = answers.map((answer) => answer.code);
    expect(codes.filter((code) => code === undefined)).toHaveLength(10);
    expect(codes.filter((code) => code === "soldOut")).toHaveLength(40);
    expect(await concert.left()).toEqual({ types: [0], pools: [0] });
    expect(await concert.mismatches()).toEqual([]);
  });

  it("never get more than the places that two types share, or wait forever", async () => {
    const concert = await office.concert([10, 10], { shared: 12 });
    const reversed = {
      ...concert,
      offers: concert.offers.toReversed(),
    };
    const answers = await Promise.all(
      (await guests(50)).map((guest, index) =>
        office.place(guest, index % 2 ? concert : reversed, [1, 1]),
      ),
    );
    const codes = answers.map((answer) => answer.code);
    expect(codes.filter((code) => code === undefined)).toHaveLength(6);
    expect(codes.filter((code) => code === "soldOut")).toHaveLength(44);
    expect((await concert.left()).pools).toEqual([0]);
    expect(await concert.mismatches()).toEqual([]);
  });
});

describe("letting go", () => {
  it("puts the tickets back on sale at once, and only once", async () => {
    const concert = await office.concert([5, 5], { shared: 8 });
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [2, 1]);
    const answers = await Promise.all(
      many(5, () => office.cancel(guest, order!.id)),
    );
    const codes = answers.map((answer) => answer.code);
    expect(codes.filter((code) => code === undefined)).toHaveLength(1);
    expect(codes.filter((code) => code === "orderClosed")).toHaveLength(4);
    expect(await concert.left()).toEqual({ types: [5, 5], pools: [8] });
    expect(
      (await office.ask("order", guest, { id: order!.id })).order,
    ).toMatchObject({ orderStatus: "cancelled" });
    // And the guest can hold tickets for this concert again.
    expect((await office.place(guest, concert, [1])).code).toBeUndefined();
  });

  it("still works when the time is up but the job hasn't run", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [2]);
    await office.timeIsUp(concert);
    const { order: cancelled } = await office.cancel(guest, order!.id);
    expect(cancelled?.orderStatus).toBe("cancelled");
    await office.runJob();
    const after = await office.ask("order", guest, { id: order!.id });
    expect(after.order?.orderStatus).toBe("cancelled");
    expect(await concert.left()).toEqual({ types: [5], pools: [5] });
  });

  it("still works after the concert is cancelled and hidden", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [2]);
    await office.sql.query(
      `update "MusicEvent" set "eventStatus" = 'cancelled', "datePublished" = null
       where id = $1`,
      [concert.uuid],
    );
    const seen = await office.ask("order", guest, { id: order!.id });
    expect(seen.order?.musicEvent.name).toBe("Paper Lanterns");
    expect((await office.cancel(guest, order!.id)).order?.orderStatus).toBe(
      "cancelled",
    );
  });
});

describe("the job that releases late holds", () => {
  it("releases the other late holds when one of them fails", async () => {
    const [broken, fine] = [
      await office.concert([5]),
      await office.concert([5]),
    ];
    const guest = await office.guest();
    const stuck = await office.place(guest, broken, [2]);
    await office.timeIsUp(broken);
    await office.place(guest, fine, [2]);
    await office.timeIsUp(fine);
    const setLeft = (available: number) =>
      office.sql.query(
        `update "Stock" set available = $2 where "musicEventId" = $1`,
        [broken.uuid, available],
      );
    // A counter that is already full can't take the tickets back.
    await setLeft(5);
    await office.runJob();
    expect((await fine.left()).types).toEqual([5]);
    const late = await office.ask("order", guest, { id: stuck.order!.id });
    expect(late.order?.orderStatus).toBe("paymentDue");
    // Once it is repaired, the next run does the rest.
    await setLeft(3);
    await office.runJob();
    expect(await broken.left()).toEqual({ types: [5], pools: [5] });
  });

  it("never lets too many tickets go while others buy them", async () => {
    const concert = await office.concert([10, 10]);
    const reversed = { ...concert, offers: concert.offers.toReversed() };
    await Promise.all(
      (await guests(10)).map((guest) => office.place(guest, concert, [1, 1])),
    );
    await office.timeIsUp(concert);
    const buyers = await guests(30);
    const [answers] = await Promise.all([
      Promise.all(
        buyers.map((guest, index) =>
          office.place(guest, index % 2 ? concert : reversed, [1, 1]),
        ),
      ),
      office.runJob(),
      office.runJob(),
    ]);
    await office.runJob();
    const codes = answers.map((answer) => answer.code);
    const held = codes.filter((code) => code === undefined).length;
    expect(codes.filter((code) => code === "soldOut")).toHaveLength(30 - held);
    expect((await concert.left()).types).toEqual([10 - held, 10 - held]);
    expect(await concert.mismatches()).toEqual([]);
  });

  it("leaves a hold alone until its time is up", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [2]);
    await office.runJob();
    expect((await concert.left()).types).toEqual([3]);

    await office.timeIsUp(concert);
    const late = await office.ask("order", guest, { id: order!.id });
    expect(late.order).toMatchObject({
      orderStatus: "paymentDue",
      isLate: true,
    });
    await office.runJob();
    const expired = await office.ask("order", guest, { id: order!.id });
    expect(expired.order?.orderStatus).toBe("expired");
    expect((await concert.left()).types).toEqual([5]);
    expect((await office.cancel(guest, order!.id)).code).toBe("orderClosed");
  });

  it("gives tickets back once, with two jobs and guests who let go", async () => {
    const concert = await office.concert([20, 20], { shared: 30 });
    const orders = await Promise.all(
      (await guests(10)).map(async (guest) => ({
        guest,
        id: (await office.place(guest, concert, [1, 1])).order!.id,
      })),
    );
    expect((await concert.left()).pools).toEqual([10]);
    await office.timeIsUp(concert);
    await Promise.all([
      office.runJob(),
      office.runJob(),
      ...orders.map(({ guest, id }) => office.cancel(guest, id)),
    ]);
    await office.runJob();
    expect(await concert.left()).toEqual({ types: [20, 20], pools: [30] });
    expect(await concert.mismatches()).toEqual([]);
  });

  it("starts with the worker, and catches up", async () => {
    const concert = await office.concert([5]);
    await office.place(await office.guest(), concert, [2]);
    await office.timeIsUp(concert);
    // A job that the previous version had, and this one doesn't.
    const old = await startJobs(office.url, {
      everyMinute: { releaseLateHolds: async () => {} },
    });
    await old.stop();
    const jobs = await startJobs(office.url, {
      everyMinute: { finishOrders: office.runJob },
    });
    try {
      await vi.waitFor(
        async () => expect((await concert.left()).types).toEqual([5]),
        { timeout: 10_000, interval: 200 },
      );
      const { rows } = await office.sql.query(
        `select name, cron from pgboss.schedule`,
      );
      expect(rows).toEqual([{ name: "finishOrders", cron: "* * * * *" }]);
    } finally {
      await jobs.stop();
    }
  });
});

describe("whose order it is", () => {
  it("shows and changes nothing for another guest", async () => {
    const concert = await office.concert([5]);
    const [owner, other] = (await guests(2)) as [string, string];
    const { order } = await office.place(owner, concert, [1]);
    const id = order!.id;
    expect(await office.ask("order", other, { id })).toMatchObject({
      order: null,
      code: undefined,
    });
    const open = await office.ask("open", other, { musicEventId: concert.id });
    expect(open.order).toBeNull();
    expect((await office.ask("orders", other)).orders?.orders).toEqual([]);
    expect((await office.cancel(other, id)).code).toBe("notFound");
    expect((await concert.left()).types).toEqual([4]);
  });

  it("finds nothing at an address that is no order, for a guest with an order", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [1]);
    for (const id of [
      "nothing-here",
      "ord_01890000000070008000000000000000",
      order!.id.replace("ord_", "con_"),
    ])
      expect(await office.ask("order", guest, { id })).toMatchObject({
        order: null,
        code: undefined,
      });
  });

  it.each([
    ["without a session", undefined],
    ["with a made-up token", "made-up"],
  ])("answers nothing %s", async (_what, token) => {
    const concert = await office.concert([5]);
    const answers = await Promise.all([
      office.place(token, concert, [1]),
      office.cancel(token, "x"),
      office.ask("order", token, { id: "x" }),
      office.ask("open", token, { musicEventId: concert.id }),
      office.ask("orders", token),
    ]);
    expect(answers.map((answer) => answer.code)).toEqual(
      many(5, () => "unauthenticated"),
    );
  });

  it("answers nothing when the session is over", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [1]);
    await office.sql.query(
      `update "Session" set expires = now() - interval '1 second'`,
    );
    const answers = await Promise.all([
      office.place(guest, concert, [1]),
      office.cancel(guest, order!.id),
      office.ask("order", guest, { id: order!.id }),
      office.ask("open", guest, { musicEventId: concert.id }),
      office.ask("orders", guest),
    ]);
    expect(answers.map((answer) => answer.code)).toEqual(
      many(5, () => "unauthenticated"),
    );
    expect((await concert.left()).types).toEqual([4]);
  });

  it("answers nothing without the app key, also with the owner's session", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [1]);
    const input = {
      idempotencyKey: randomUUID(),
      musicEventId: concert.id,
      orderedItem: [{ offerId: concert.offers[0], orderQuantity: 1 }],
    };
    for (const [id, variables] of [
      ["place", { input }],
      ["cancel", { input: { orderId: order!.id } }],
      ["order", { id: order!.id }],
      ["open", { musicEventId: concert.id }],
      ["orders", {}],
    ] as const) {
      const response = await send(id, variables, {
        authorization: `Bearer ${guest}`,
      });
      expect(response.status).toBe(401);
      expect(await response.text()).not.toContain(order!.id);
    }
    expect((await concert.left()).types).toEqual([4]);
  });

  it("is never cached", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [1]);
    for (const [id, variables] of [
      ["order", { id: order!.id }],
      ["open", { musicEventId: concert.id }],
      ["orders", {}],
    ] as const) {
      const response = await send(id, variables, {
        "x-app-key": "test-app-key",
        authorization: `Bearer ${guest}`,
      });
      expect(await response.text()).toContain(order!.id);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("keeps the session token out of the logs, also when something breaks", async () => {
    const log = vi.mocked(console.log);
    log.mockClear();
    const [concert, other] = [
      await office.concert([5]),
      await office.concert([5]),
    ];
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [1]);
    await office.cancel(guest, order!.id);
    await office.place(guest, other, [1]);
    await office.timeIsUp(other);
    await office.runJob();
    // And when the database fails halfway.
    await office.sql.query(
      `alter table "Reservation" add constraint broken check (false) not valid`,
    );
    try {
      const failed = await office.place(guest, concert, [1]);
      expect(failed.code).toBe("internal");
    } finally {
      await office.sql.query(
        `alter table "Reservation" drop constraint broken`,
      );
    }
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(guest);
    expect(await concert.left()).toEqual({ types: [5], pools: [5] });
  });

  it("goes on in a session that gets 7 more days", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [1]);
    const response = await send(
      "start",
      {},
      { "x-app-key": "test-app-key", authorization: `Bearer ${guest}` },
    );
    expect(response.status).toBe(200);
    const { orders } = await office.ask("orders", guest);
    expect(orders?.orders.map((one) => one.id)).toEqual([order!.id]);
  });

  it("lists 20 orders unless asked otherwise", async () => {
    const guest = await office.guest();
    for (const _ of many(21, () => null))
      await office.place(guest, await office.concert([5]), [1]);
    const { orders } = await office.ask("orders", guest);
    expect(orders?.orders).toHaveLength(20);
    expect(orders?.nextCursor).not.toBeNull();
  });

  it("lists a guest's orders in pages, the newest first", async () => {
    const guest = await office.guest();
    const ids: string[] = [];
    for (const _ of many(3, () => null)) {
      const concert = await office.concert([5]);
      ids.unshift((await office.place(guest, concert, [1])).order!.id);
    }
    const first = (await office.ask("orders", guest, { first: 2 })).orders!;
    expect(first.orders.map((order) => order.id)).toEqual(ids.slice(0, 2));
    const second = await office.ask("orders", guest, {
      first: 2,
      after: first.nextCursor,
    });
    expect(second.orders?.orders.map((order) => order.id)).toEqual(
      ids.slice(2),
    );
    expect(second.orders?.nextCursor).toBeNull();
  });
});

describe("the database", () => {
  it("refuses more than 10 tickets, a second hold and a counter below zero", async () => {
    const concert = await office.concert([5]);
    await office.place(await office.guest(), concert, [1]);
    const of = `where "musicEventId" = '${concert.uuid}'`;
    for (const [statement, constraint] of [
      [`update "Order" set "ticketCount" = 11 ${of}`, "Order_ticketCount"],
      [
        `insert into "Reservation" ("orderId", expires) select id, now() from "Order" ${of}`,
        "Reservation_orderId",
      ],
      [`update "Stock" set available = -1 ${of}`, "Stock_available"],
    ] as const)
      await expect(office.sql.query(statement)).rejects.toMatchObject({
        constraint,
      });
  });

  it("refuses the same key twice, and a second unpaid order for a concert", async () => {
    const concert = await office.concert([5]);
    await office.place(await office.guest(), concert, [1]);
    const copy = (key: string, orderStatus: string, dateClosed: string) =>
      office.sql.query(
        `insert into "Order" ("customerId", "organizerId", "musicEventId", "idempotencyKey",
           "requestHash", "ticketCount", "totalInCents", "priceCurrency", "orderStatus", "dateClosed")
         select "customerId", "organizerId", "musicEventId", ${key},
           "requestHash", "ticketCount", "totalInCents", "priceCurrency", '${orderStatus}', ${dateClosed}
         from "Order" where "musicEventId" = $1`,
        [concert.uuid],
      );
    await expect(
      copy(`"idempotencyKey"`, "cancelled", "now()"),
    ).rejects.toMatchObject({ constraint: "Order_customerId_idempotencyKey" });
    await expect(copy("'another'", "paymentDue", "null")).rejects.toMatchObject(
      { constraint: "Order_unpaid" },
    );
  });
});
