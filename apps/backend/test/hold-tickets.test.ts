import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startJobs } from "../src/jobs.ts";
import { expireLateOrders } from "../src/modules/orders/index.ts";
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
});

describe("the job that releases late holds", () => {
  it("leaves a hold alone until its time is up", async () => {
    const concert = await office.concert([5]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [2]);
    await expireLateOrders(office.db);
    expect((await concert.left()).types).toEqual([3]);

    await office.timeIsUp(concert);
    const late = await office.ask("order", guest, { id: order!.id });
    expect(late.order).toMatchObject({
      orderStatus: "paymentDue",
      isLate: true,
    });
    await expireLateOrders(office.db);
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
      expireLateOrders(office.db),
      expireLateOrders(office.db),
      ...orders.map(({ guest, id }) => office.cancel(guest, id)),
    ]);
    await expireLateOrders(office.db);
    expect(await concert.left()).toEqual({ types: [20, 20], pools: [30] });
    expect(await concert.mismatches()).toEqual([]);
  });

  it("starts with the worker, and catches up", async () => {
    const concert = await office.concert([5]);
    await office.place(await office.guest(), concert, [2]);
    await office.timeIsUp(concert);
    const jobs = await startJobs(office.url, {
      everyMinute: { releaseLateHolds: () => expireLateOrders(office.db) },
    });
    try {
      await vi.waitFor(
        async () => expect((await concert.left()).types).toEqual([5]),
        { timeout: 10_000, interval: 200 },
      );
      const { rows } = await office.sql.query(
        `select cron from pgboss.schedule where name = 'releaseLateHolds'`,
      );
      expect(rows).toEqual([{ cron: "* * * * *" }]);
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
});
