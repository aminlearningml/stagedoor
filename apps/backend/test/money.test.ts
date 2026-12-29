// Fees, discount codes, the balance and payouts (RFC-007, sections 7 to 10).
import { readdirSync, readFileSync } from "node:fs";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { connectDatabase } from "../src/database.ts";
import { writeId } from "../src/ids.ts";
import { saveTerms } from "../src/modules/billing/index.ts";
import { openBoxOffice } from "./box-office.ts";
import { freshDatabase } from "./fresh-database.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let admin: string;
let support: string;
const log = vi.spyOn(console, "log");

beforeAll(async () => {
  log.mockImplementation(() => {});
  office = await openBoxOffice();
  admin = await office.stagedoor("admin");
  support = await office.stagedoor("support");
});
beforeEach(() => {
  office.payments.payoutsFail = false;
  office.payments.isDown = false;
});
afterAll(() => office.close());

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

/** An organiser of its own, so each test has its own balance. */
async function organiser() {
  const id = await office.addOrganizer("Money Makers");
  const own = { isShared: false };
  const owner = await office.colleague("owner", id, own);
  return {
    uuid: id,
    id: writeId("Organization", id),
    owner: owner.token,
    ownerId: owner.id,
    staff: (await office.colleague("eventManager", id, own)).token,
  };
}
type Organiser = Awaited<ReturnType<typeof organiser>>;

/** A published concert with the fee of today. Its first type costs 10.50, the second 21.00. */
async function concert(by: Organiser, types = [50]) {
  const made = await office.concert(types, {
    musicEvent: { organizerId: by.uuid, createdByUserId: by.ownerId },
  });
  await saveTerms(office.db, {
    musicEventId: made.uuid,
    organizerId: by.uuid,
    priceCurrency: "EUR",
  });
  return made;
}
type Concert = Awaited<ReturnType<typeof concert>>;

const data = async <Result>(
  query: Parameters<typeof office.ask>[0],
  token: string | undefined,
  variables: object = {},
): Promise<Result> => {
  const answer = await office.ask(query, token, variables);
  expect(answer.code).toBeUndefined();
  return Object.values(answer.data!)[0] as Result;
};

interface Priced {
  orderStatus: string;
  totalInCents: number;
  discountCode: string | null;
  refundedInCents: number;
  orderedItem: {
    originalPriceInCents: number;
    discountInCents: number;
    feeInCents: number;
    priceInCents: number;
    tickets: { id: string }[];
  }[];
  refundRequests: { requestStatus: string; amountInCents: number }[];
  payment: { refunds: { reason: string; amountInCents: number }[] } | null;
}

interface Code {
  id: string;
  code: string;
  uses: number;
  discountStatus: string;
}

const code = (by: Organiser, at: Concert, changes: object = {}) =>
  office.ask("createCode", by.owner, {
    input: {
      musicEventId: at.id,
      code: "spring10",
      kind: "percentage",
      value: 10,
      validFrom: inDays(-1),
      maximumUses: 100,
      ...changes,
    },
  });
const codeId = async (by: Organiser, at: Concert, changes: object = {}) =>
  ((await code(by, at, changes)).data!["createDiscountCode"] as Code).id;
const usesOf = async (by: Organiser, at: Concert) =>
  (await data<{ discountCodes: Code[] }>("ownPrices", by.owner, { id: at.id }))
    .discountCodes[0]!.uses;

const order = (
  token: string,
  at: Concert,
  quantity: number,
  discountCode?: string,
) =>
  office.ask("place", token, {
    input: {
      idempotencyKey: crypto.randomUUID(),
      musicEventId: at.id,
      discountCode,
      orderedItem: [{ offerId: at.offers[0], orderQuantity: quantity }],
    },
  });

async function buy(at: Concert, quantity = 2, discountCode?: string) {
  const guest = await office.guest();
  const id = (await order(guest, at, quantity, discountCode)).order!.id;
  await office.pay(guest, id);
  const now = () => data<Priced>("priced", guest, { id });
  return { guest, id, now };
}
type Purchase = Awaited<ReturnType<typeof buy>>;

const requestRefund = async (buyer: Purchase, howMany = 1) => {
  const found = await buyer.now();
  return office.ask("requestRefund", buyer.guest, {
    input: {
      orderId: buyer.id,
      ticketIds: found.orderedItem[0]!.tickets.slice(0, howMany).map(
        (one) => one.id,
      ),
      reason: "ill",
    },
  });
};
const accept = async (by: Organiser, buyer: Purchase) => {
  const { data: answer } = await office.ask("money", buyer.guest, {
    id: buyer.id,
  });
  const found = answer!["order"] as { refundRequests: { id: string }[] };
  await office.ask("accept", by.owner, {
    input: { refundRequestId: found.refundRequests[0]!.id },
  });
};
const cancelConcert = async (by: Organiser, at: Concert) => {
  await data("cancelConcert", by.owner, {
    input: { musicEventId: at.id, version: 1 },
  });
  await office.handleChanges();
  await office.runJob();
};
const isOver = (at: Concert, daysAgo = 8) =>
  office.sql.query(
    `update "MusicEvent" set "startDate" = now() - make_interval(days => $2) where id = $1`,
    [at.uuid, daysAgo],
  );

interface Finance {
  balances: { totalInCents: number; readyInCents: number }[];
  payoutAccount: { maskedNumber: string; usableFrom: string } | null;
  payouts: { payoutStatus: string; amountInCents: number }[];
}
const finance = (by: Organiser) =>
  data<Finance>("finance", by.owner, { organizerId: by.id });
const setAccount = (by: Organiser, accountNumber = "TEST12345678") =>
  office.ask("setAccount", by.owner, {
    input: { organizerId: by.id, holderName: "Money BV", accountNumber },
  });
const entries = async (by: Organiser) =>
  (
    await data<{
      entries: {
        kind: string;
        amountInCents: number;
        payoutId: string | null;
      }[];
    }>("entries", by.owner, { organizerId: by.id, first: 50 })
  ).entries;

/** What customers paid and got back, against the organiser's balance and our fees. */
async function sumsOf(by: Organiser) {
  const { rows } = await office.sql.query<{
    paid: number;
    balance: number;
    fees: number;
    costs: number;
  }>(
    `with own as (select * from "Order" where "organizerId" = $1)
     select
       (select coalesce(sum(p."amountInCents" - p."refundedInCents"), 0)::int
          from "Payment" p join own o on o.id = p."orderId" where p."paymentStatus" = 'complete') as paid,
       (select coalesce(sum("amountInCents"), 0)::int from "BalanceEntry" where "organizerId" = $1) as balance,
       (select coalesce(sum(i."feeInCents" * i."orderQuantity"), 0)::int
          from "OrderItem" i join own o on o.id = i."orderId" where o."orderStatus" <> 'expired')
       - (select coalesce(sum(r."feeInCents"), 0)::int
          from "Refund" r join "Payment" p on p.id = r."paymentId" join own o on o.id = p."orderId") as fees,
       (select coalesce(-sum("amountInCents"), 0)::int from "BalanceEntry"
          where "organizerId" = $1 and kind = 'paymentCost') as costs`,
    [by.uuid],
  );
  return rows[0]!;
}

describe("the fee", () => {
  it("is in the price that everybody sees and pays", async () => {
    const by = await organiser();
    const at = await concert(by);
    // 4% of 10.50 is 0.42, and then 0.99.
    expect(await data("prices", undefined, { id: at.id })).toEqual({
      lowPriceInCents: 1191,
      offers: [{ priceInCents: 1191, price: "11.91", feeInCents: 141 }],
    });
    const buyer = await buy(at);
    expect(await buyer.now()).toMatchObject({
      totalInCents: 2382,
      orderedItem: [
        {
          originalPriceInCents: 1050,
          discountInCents: 0,
          feeInCents: 141,
          priceInCents: 1191,
        },
      ],
    });
    expect(await data("ownPrices", by.owner, { id: at.id })).toMatchObject({
      fee: { feeBasisPoints: 400, feeInCents: 99, promotionName: null },
      offers: [{ priceInCents: 1050, customerPriceInCents: 1191 }],
      sales: { sold: 2, incomeInCents: 2100 },
    });
  });

  it("stays for a published concert when an admin changes it", async () => {
    const by = await organiser();
    const published = await concert(by);
    const draft = await office.concert([10], {
      musicEvent: {
        organizerId: by.uuid,
        createdByUserId: by.ownerId,
        datePublished: null,
      },
    });
    const before = await data<{ version: number }>("settings", support);
    const change = (token: string, changes: object = {}) =>
      office.ask("changeSettings", token, {
        input: {
          version: before.version,
          reason: "a new fee",
          languages: ["en"],
          feeBasisPoints: 1000,
          currencyFees: ["EUR", "GBP", "USD"].map((priceCurrency) => ({
            priceCurrency,
            feeInCents: 50,
          })),
          ...changes,
        },
      });
    expect((await change(support)).code).toBe("forbidden");
    expect((await change(by.owner)).code).toBe("forbidden");
    expect((await change(admin, { languages: ["nl"] })).field).toBe(
      "languages",
    );
    expect((await change(admin, { currencyFees: [] })).field).toBe(
      "currencyFees",
    );
    expect((await change(admin)).code).toBeUndefined();
    expect((await change(admin)).code).toBe("changedMeanwhile");
    const fee = async (at: Concert) =>
      (await data<{ fee: object }>("ownPrices", by.owner, { id: at.id })).fee;
    expect(await fee(published)).toMatchObject({ feeInCents: 99 });
    expect(await fee(draft)).toMatchObject({
      feeBasisPoints: 1000,
      feeInCents: 50,
    });
    // Back, for the other tests.
    await change(admin, {
      version: before.version + 1,
      feeBasisPoints: 400,
      currencyFees: ["EUR", "GBP", "USD"].map((priceCurrency) => ({
        priceCurrency,
        feeInCents: 99,
      })),
    });
  });

  it("is lower during a promotion, also for concerts on sale", async () => {
    const at = await concert(await organiser());
    const price = async () =>
      (
        await data<{ lowPriceInCents: number }>("prices", undefined, {
          id: at.id,
        })
      ).lowPriceInCents;
    const start = (token: string, changes: object = {}) =>
      office.ask("startPromotion", token, {
        input: {
          name: "Summer",
          kind: "amount",
          value: 100,
          priceCurrency: "EUR",
          validFrom: inDays(-1),
          validThrough: inDays(1),
          ...changes,
        },
      });
    expect((await start(support)).code).toBe("forbidden");
    expect((await start(admin, { priceCurrency: null })).field).toBe(
      "priceCurrency",
    );
    expect((await start(admin, { validThrough: inDays(-2) })).field).toBe(
      "validThrough",
    );
    const later = await start(admin, {
      validFrom: inDays(1),
      validThrough: inDays(2),
    });
    expect(later.code).toBeUndefined();
    expect(await price()).toBe(1191);
    const { data: answer } = await start(admin);
    const { id } = answer!["startFeePromotion"] as { id: string };
    expect(await price()).toBe(1091);
    const during = await buy(at);
    const end = () =>
      office.ask("endPromotion", admin, { input: { feePromotionId: id } });
    expect((await end()).code).toBeUndefined();
    expect((await end()).code).toBeUndefined();
    expect(await price()).toBe(1191);
    expect((await during.now()).totalInCents).toBe(2182);
  });
});

describe("a discount code", () => {
  it("is for who may change it", async () => {
    const by = await organiser();
    const at = await concert(by);
    const other = await organiser();
    const shared = await office.colleague("owner", by.uuid);
    expect((await code(other, at)).code).toBe("notFound");
    expect((await code({ ...by, owner: admin }, at)).code).toBe("forbidden");
    expect((await code({ ...by, owner: shared.token }, at)).code).toBe(
      "sharedAccount",
    );
    expect((await code({ ...by, owner: by.staff }, at)).code).toBeUndefined();
    expect((await code(by, at)).code).toBe("codeTaken");
    expect((await code(by, at, { code: "a b" })).field).toBe("code");
    expect((await code(by, at, { code: "half", value: 91 })).field).toBe(
      "value",
    );
  });

  it("shows the price first, and then charges it", async () => {
    const by = await organiser();
    const at = await concert(by);
    await code(by, at);
    const offers = (typed: string) =>
      data("discounted", undefined, { musicEventId: at.id, code: typed });
    expect(await offers("nothing")).toBeNull();
    // 10.50 less 10% is 9.45, and the fee on that is 1.37.
    expect(await offers("Spring10")).toEqual([
      {
        offerId: at.offers[0],
        discountInCents: 105,
        priceInCents: 1082,
        price: "10.82",
      },
    ]);
    const buyer = await buy(at, 2, "SPRING10");
    expect(await buyer.now()).toMatchObject({
      totalInCents: 2164,
      discountCode: "SPRING10",
      orderedItem: [{ discountInCents: 105, feeInCents: 137 }],
    });
    expect(await usesOf(by, at)).toBe(1);
    expect(await data("ownPrices", by.owner, { id: at.id })).toMatchObject({
      sales: { incomeInCents: 1890 },
      offers: [{ sales: { incomeInCents: 1890 } }],
    });
  });

  it("gives the same answer for every way of not working", async () => {
    const by = await organiser();
    const at = await concert(by);
    await code(by, at, { code: "LATER", validFrom: inDays(1) });
    await code(by, at, {
      code: "GONE",
      validFrom: inDays(-3),
      validThrough: inDays(-2),
    });
    const paused = await codeId(by, at, { code: "PAUSED" });
    await data("pauseCode", by.owner, { input: { discountCodeId: paused } });
    await data("pauseCode", by.owner, { input: { discountCodeId: paused } });
    const guest = await office.guest();
    for (const typed of ["LATER", "GONE", "PAUSED", "NEVER", ""])
      expect((await order(guest, at, 1, typed)).code).toBe("codeNotValid");
    // Nothing was held: the whole order was undone.
    expect(await at.left()).toEqual({ types: [50], pools: [50] });
    await data("resumeCode", by.owner, { input: { discountCodeId: paused } });
    expect((await order(guest, at, 1, "PAUSED")).code).toBeUndefined();
  });

  it("is never used more often than its maximum, and a use comes back", async () => {
    const by = await organiser();
    const at = await concert(by);
    await code(by, at, { maximumUses: 5 });
    const guests = await Promise.all(
      Array.from({ length: 20 }, () => office.guest()),
    );
    const answers = await Promise.all(
      guests.map((guest) => order(guest, at, 1, "SPRING10")),
    );
    expect(answers.filter((one) => !one.code)).toHaveLength(5);
    expect(await usesOf(by, at)).toBe(5);
    // One lets go, and the time of the others runs out.
    const first = answers.findIndex((one) => !one.code);
    await office.cancel(guests[first], answers[first]!.order!.id);
    expect(await usesOf(by, at)).toBe(4);
    await office.timeIsUp(at);
    await office.runJob();
    expect(await usesOf(by, at)).toBe(0);
    expect(await at.mismatches()).toEqual([]);
  });
});

describe("money back and the balance", () => {
  it("keeps our fee when the customer asks, and returns it after a cancellation", async () => {
    const by = await organiser();
    const at = await concert(by);
    await code(by, at);
    const buyer = await buy(at, 2, "SPRING10");
    await requestRefund(buyer);
    expect((await buyer.now()).refundRequests[0]!.amountInCents).toBe(945);
    await accept(by, buyer);
    expect((await buyer.now()).refundedInCents).toBe(945);
    expect(await usesOf(by, at)).toBe(1);
    await cancelConcert(by, at);
    expect(await buyer.now()).toMatchObject({
      refundedInCents: 945 + 1082,
      refundRequests: [{ amountInCents: 945 }],
      payment: {
        refunds: [
          { reason: "eventCancelled", amountInCents: 1082 },
          { reason: "requested", amountInCents: 945 },
        ],
      },
    });
    expect(
      (await entries(by)).map((one) => [one.kind, one.amountInCents]),
    ).toEqual([
      ["paymentCost", -32],
      ["refund", -945],
      ["refund", -945],
      ["sale", 1890],
    ]);
    const sums = await sumsOf(by);
    // Not a cent gets lost or appears.
    expect(sums.paid).toBe(sums.balance + sums.fees + sums.costs);
    expect(sums).toMatchObject({ paid: 137, fees: 137, balance: -32 });
  });

  it("counts our fees that stay", async () => {
    const before = await data<{ feesInCents: number }[]>(
      "platformIncome",
      admin,
    );
    const by = await organiser();
    const at = await concert(by);
    const buyer = await buy(at, 2);
    await requestRefund(buyer);
    await accept(by, buyer);
    const cancelled = await concert(by);
    await buy(cancelled, 2);
    await cancelConcert(by, cancelled);
    const after = await data<{ feesInCents: number }[]>(
      "platformIncome",
      admin,
    );
    expect(after[0]!.feesInCents - (before[0]?.feesInCents ?? 0)).toBe(282);
    expect((await office.ask("platformIncome", support)).code).toBe(
      "forbidden",
    );
  });

  it("has no sale for a payment that came too late", async () => {
    const by = await organiser();
    const at = await concert(by);
    const guest = await office.guest();
    const { id } = (await order(guest, at, 1)).order!;
    office.payments.beforeAnswer = async () => {
      office.payments.beforeAnswer = async () => {};
      await office.timeIsUp(at, 6);
      await office.runJob();
    };
    await office.pay(guest, id);
    expect(await entries(by)).toEqual([]);
    expect(await data("priced", guest, { id })).toMatchObject({
      refundedInCents: 1191,
    });
  });
});

describe("paying an organiser", () => {
  it("pays once, after the concert, also with two workers", async () => {
    const by = await organiser();
    const at = await concert(by);
    await buy(at, 2);
    expect((await setAccount(by, "NL91ABNA0417164300")).field).toBe(
      "accountNumber",
    );
    expect((await setAccount(by)).code).toBeUndefined();
    await office.payOrganisers();
    // Six days after the concert is too early.
    await isOver(at, 6);
    await office.payOrganisers();
    expect(await finance(by)).toMatchObject({
      balances: [{ totalInCents: 2100, readyInCents: 0 }],
      payoutAccount: { maskedNumber: "****5678" },
      payouts: [],
    });
    await isOver(at);
    expect((await finance(by)).balances[0]!.readyInCents).toBe(2100);
    await Promise.all([office.payOrganisers(), office.payOrganisers()]);
    expect(await finance(by)).toMatchObject({
      balances: [],
      payouts: [{ payoutStatus: "complete", amountInCents: 2100 }],
    });
    expect((await entries(by))[0]!.payoutId).toMatch(/^out_/);
    const { rows } = await office.sql.query(
      `select * from "PayoutAccount" where "organizerId" = $1`,
      [by.uuid],
    );
    expect(JSON.stringify(rows)).not.toContain("12345678");
  });

  it("waits while a request is open, and after a postponement", async () => {
    const by = await organiser();
    const at = await concert(by);
    const buyer = await buy(at, 2);
    await requestRefund(buyer);
    await setAccount(by);
    await isOver(at);
    await office.payOrganisers();
    expect((await finance(by)).payouts).toEqual([]);
    await office.sql.query(
      `update "RefundRequest" set "requestStatus" = 'withdrawn', "dateDecided" = now()`,
    );
    await office.sql.query(
      `update "MusicEvent" set "eventStatus" = 'postponed' where id = $1`,
      [at.uuid],
    );
    await office.payOrganisers();
    expect((await finance(by)).payouts).toEqual([]);
  });

  it("takes a debt from the next payout", async () => {
    const by = await organiser();
    const cancelled = await concert(by);
    await buy(cancelled, 1);
    await cancelConcert(by, cancelled);
    await setAccount(by);
    await office.payOrganisers();
    // Sale and refund are equal, so only the costs are left: below zero.
    expect(await finance(by)).toMatchObject({
      balances: [{ totalInCents: -32, readyInCents: -32 }],
      payouts: [],
    });
    const next = await concert(by);
    await buy(next, 1);
    await isOver(next);
    await office.payOrganisers();
    expect((await finance(by)).payouts).toMatchObject([
      { amountInCents: 1018 },
    ]);
  });

  it("waits 3 days for a new account, and tries a failed payout again", async () => {
    const by = await organiser();
    const at = await concert(by);
    await buy(at, 1);
    await isOver(at);
    await setAccount(by);
    await setAccount(by, "TEST99999999");
    await office.payOrganisers();
    expect((await finance(by)).payouts).toEqual([]);
    await office.sql.query(
      `update "PayoutAccount" set "usableFrom" = now() where "organizerId" = $1`,
      [by.uuid],
    );
    office.payments.payoutsFail = true;
    await office.payOrganisers();
    expect((await finance(by)).payouts).toMatchObject([
      { payoutStatus: "failed" },
    ]);
    office.payments.payoutsFail = false;
    await office.payOrganisers();
    expect((await finance(by)).payouts).toMatchObject([
      { payoutStatus: "complete" },
    ]);
    expect(office.payments.payouts.size).toBeGreaterThanOrEqual(2);
  });

  it("shows the money only to the owner and an admin", async () => {
    const by = await organiser();
    const other = await organiser();
    const ask = (token: string) =>
      office.ask("finance", token, { organizerId: by.id });
    expect((await ask(by.staff)).code).toBe("forbidden");
    expect((await ask(support)).code).toBe("forbidden");
    expect((await ask(other.owner)).data).toEqual({ organizerFinance: null });
    expect((await ask(admin)).code).toBeUndefined();
    const shared = await office.colleague("owner", by.uuid);
    expect((await setAccount({ ...by, owner: shared.token })).code).toBe(
      "sharedAccount",
    );
    expect((await setAccount({ ...by, owner: by.staff })).code).toBe(
      "forbidden",
    );
  });
});

it("gives the fee back after a move, also for a request from before it", async () => {
  const by = await organiser();
  // It starts in 3 days, so the organiser's yes alone isn't enough.
  const at = await concert(by);
  await office.sql.query(
    `update "MusicEvent" set "startDate" = now() + interval '3 days' where id = $1`,
    [at.uuid],
  );
  const early = await buy(at, 2);
  const late = await buy(at, 1);
  await requestRefund(early);
  await data("moveConcert", by.owner, {
    input: {
      musicEventId: at.id,
      version: 1,
      placeId: writeId("Place", office.placeId),
      startDate: inDays(60),
    },
  });
  await accept(by, early);
  await office.runJob();
  // 10.50 and the fee of 1.41.
  expect((await early.now()).payment!.refunds).toEqual([
    { reason: "eventMoved", amountInCents: 1191 },
  ]);
  // And the rest of the same payment, and then another payment.
  const rest = (await early.now()).orderedItem[0]!.tickets[1]!.id;
  await data("requestRefund", early.guest, {
    input: { orderId: early.id, ticketIds: [rest], reason: "ill" },
  });
  await requestRefund(late);
  await office.runJob();
  expect((await early.now()).refundedInCents).toBe(2382);
  const found = await entries(by);
  const of = (kind: string) =>
    found.filter((one) => one.kind === kind).map((one) => one.amountInCents);
  expect(of("refund")).toEqual([-1050, -1050, -1050]);
  // Once for each payment, however many times its tickets go back.
  expect(of("paymentCost")).toEqual([-32, -32]);
});

/** A paid order with a refund, as the tables of before this step held it. */
const oldSale = (reservation: string, total: number, reason: string) => `
      with o as (insert into "Order" ("customerId", "organizerId", "musicEventId",
          "idempotencyKey", "requestHash", "orderStatus", "ticketCount", "totalInCents",
          "priceCurrency", "dateClosed")
        values (uuidv7(), '00000000-0000-0000-0000-000000000001',
          '00000000-0000-0000-0000-000000000002', uuidv7()::text, 'x',
          '${reservation === "confirmed" ? "paid" : "expired"}', 2, ${total}, 'EUR',
          ${reservation === "confirmed" ? "null" : "now()"}) returning id),
      h as (insert into "Reservation" ("orderId", "reservationStatus", expires, "dateEnded")
        select id, '${reservation}', now(), now() from o),
      p as (insert into "Payment" ("orderId", "amountInCents", "paymentStatus", "dateEnded",
          "refundedInCents")
        select id, ${total}, 'complete', now(), 1000 from o returning id),
      r as (insert into "Refund" ("paymentId", "amountInCents", reason)
        select id, 1000, '${reason}' from p returning id)
      insert into "RefundItem" ("refundId", "ticketId", "priceInCents")
      select id, uuidv7(), 1000 from r where '${reason}' <> 'latePayment'`;

it("writes the balance of what was sold and refunded before this step", async () => {
  const fresh = await freshDatabase();
  const database = connectDatabase(fresh.url);
  const run = (statement: string) => database.db.execute(statement);
  try {
    await run("drop schema public cascade; create schema public");
    const folder = new URL("../migrations/", import.meta.url);
    const files = readdirSync(folder)
      .filter((name) => name.endsWith(".sql"))
      .toSorted();
    const step = files.findIndex((name) => name.startsWith("0013_"));
    const migrate = async (names: string[]) => {
      for (const name of names)
        await run(readFileSync(new URL(name, folder), "utf8"));
    };
    await migrate(files.slice(0, step));
    // One order that was paid and partly refunded, and one payment that came too late.
    await run(oldSale("confirmed", 2000, "requested"));
    await run(oldSale("released", 3000, "latePayment"));
    await migrate(files.slice(step));
    const { rows } = await database.db.execute(
      `select kind, "amountInCents" from "BalanceEntry" order by "amountInCents"`,
    );
    expect(rows).toEqual([
      { kind: "refund", amountInCents: -1000 },
      { kind: "sale", amountInCents: 2000 },
    ]);
  } finally {
    await database.close();
    await fresh.drop();
  }
});
