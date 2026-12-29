import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeId } from "../src/ids.ts";
import { openBoxOffice, type OrganizerConcertAnswer } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let owner: string;
let staff: string;

beforeAll(async () => {
  office = await openBoxOffice();
  owner = (await office.colleague("owner")).token;
  staff = (await office.colleague("staff")).token;
});
afterAll(() => office.close());

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

async function list(
  token: string | undefined,
  name: string,
  organizerId = office.organizerId,
  options = {},
) {
  const { data, code } = await office.ask("organizerList", token, {
    organizerId: writeId("Organization", organizerId),
    list: name,
    ...options,
  });
  const page = data?.["organizerMusicEvents"] as
    | { musicEvents: OrganizerConcertAnswer[]; nextCursor: string | null }
    | undefined;
  return { ...page, code, ids: page?.musicEvents.map((one) => one.id) };
}

describe("the lists of an organiser", () => {
  it("put each concert in one list, in the right order, over pages", async () => {
    const organizerId = await office.addOrganizer("Sorted Shows");
    const { token } = await office.colleague("staff", organizerId);
    const add = async (musicEvent: object) =>
      (
        await office.concert([5], {
          musicEvent: { organizerId, ...musicEvent },
        })
      ).id;
    const draft = { datePublished: null };
    const draft1 = await add({ ...draft, startDate: inDays(9) });
    const draft2 = await add({ ...draft, startDate: inDays(-9) });
    const late = await add({ startDate: inDays(20) });
    const soon = await add({ startDate: inDays(2), eventStatus: "cancelled" });
    const postponed = await add({
      startDate: inDays(-3),
      eventStatus: "postponed",
    });
    const old = await add({ startDate: inDays(-8) });
    const recent = await add({ startDate: inDays(-1) });

    for (const [name, expected] of [
      ["draft", [draft2, draft1]],
      ["upcoming", [postponed, soon, late]],
      ["past", [recent, old]],
    ] as const) {
      expect((await list(token, name, organizerId)).ids).toEqual(expected);
      const seen: (string | undefined)[] = [];
      let after: string | null | undefined;
      do {
        const page = await list(token, name, organizerId, { first: 1, after });
        seen.push(...page.ids!);
        after = page.nextCursor;
      } while (after);
      expect(seen).toEqual(expected);
    }
  });

  it("refuse a wrong page size or cursor", async () => {
    for (const options of [{ first: 0 }, { first: 51 }, { after: "x" }])
      expect(
        (await list(owner, "draft", office.organizerId, options)).code,
      ).toBe("invalidInput");
  });
});

describe("who sees what", () => {
  it("hides the concerts of another organiser as if they don't exist", async () => {
    const organizerId = await office.addOrganizer("The Others");
    const theirs = await office.concert([5], { musicEvent: { organizerId } });
    expect((await list(owner, "upcoming", organizerId)).code).toBe("notFound");
    const { data, code } = await office.ask("organizerOne", owner, {
      id: theirs.id,
    });
    expect([data, code]).toEqual([{ organizerMusicEvent: null }, undefined]);
  });

  it("needs a dashboard session", async () => {
    const { id } = await office.concert([5]);
    for (const token of [undefined, "made-up", await office.guest()]) {
      expect((await list(token, "upcoming")).code).toBe("unauthenticated");
      expect((await office.ask("organizerOne", token, { id })).code).toBe(
        "unauthenticated",
      );
    }
  });

  it("shows the income to the owner, and null to staff", async () => {
    const concert = await office.concert([10]);
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [2]);
    await office.pay(guest, order!.id);
    for (const [token, income] of [
      [owner, { incomeInCents: 2100, income: "21.00" }],
      [staff, { incomeInCents: null, income: null }],
    ] as const) {
      const one = await office.asOrganizer(token, concert.id);
      const listed = (await list(token, "upcoming")).musicEvents!.find(
        ({ id }) => id === concert.id,
      );
      expect(listed).toEqual(one);
      expect(one).toMatchObject({
        sales: { sold: 2, ...income },
        offers: [{ sales: { sold: 2, ...income } }],
      });
    }
  });

  it("stops at once when a role ends", async () => {
    const { token, id } = await office.colleague("owner");
    const concert = await office.concert([5]);
    expect(await office.asOrganizer(token, concert.id)).not.toBeNull();
    await office.sql.query(
      `update "OrganizationRole" set "dateEnded" = now() where "userId" = $1`,
      [id],
    );
    expect(await office.asOrganizer(token, concert.id)).toBeNull();
    expect((await list(token, "upcoming")).code).toBe("notFound");
  });

  it("forbids a role that may not look", async () => {
    await office.sql.query(
      `insert into "Role" (name, kind) values ('door', 'organizer')`,
    );
    const { token } = await office.colleague("door");
    const { id } = await office.concert([5]);
    expect((await list(token, "upcoming")).code).toBe("forbidden");
    expect((await office.ask("organizerOne", token, { id })).code).toBe(
      "forbidden",
    );
  });
});

describe("the ticket counts", () => {
  it("follow every hold, payment and release", async () => {
    const concert = await office.concert([10, 10], { shared: 12 });
    const guests = await Promise.all([1, 2, 3].map(() => office.guest()));
    const [paid, , cancelled] = await Promise.all([
      office.place(guests[0], concert, [3, 0]),
      office.place(guests[1], concert, [1, 2]),
      office.place(guests[2], concert, [0, 4]),
    ]);
    await office.pay(guests[0], paid.order!.id);
    await office.cancel(guests[2], cancelled.order!.id);
    expect(await office.asOrganizer(owner, concert.id)).toMatchObject({
      sales: { capacity: 12, sold: 3, held: 3, left: 6, incomeInCents: 3150 },
      offers: [
        { sales: { capacity: 10, sold: 3, held: 1, left: 6 } },
        { sales: { capacity: 10, sold: 0, held: 2, left: 6 } },
      ],
    });
  });

  it("show an income that is too large for an Int", async () => {
    const concert = await office.concert([100_000], {
      offer: { priceInCents: 100_000 },
    });
    for (const table of ["Stock", "StockPool"])
      await office.sql.query(
        `update "${table}" set available = 0 where "musicEventId" = $1`,
        [concert.uuid],
      );
    expect((await office.asOrganizer(owner, concert.id))?.sales).toMatchObject({
      incomeInCents: 10_000_000_000,
      income: "100000000.00",
    });
  });
});

describe("a concert in the dashboard", () => {
  it("has no label for customers while it is a draft or a type is withdrawn", async () => {
    const draft = await office.concert([5], {
      musicEvent: { datePublished: null },
    });
    const withdrawn = await office.concert([5], {
      offer: { offerStatus: "withdrawn" },
    });
    expect(await office.asOrganizer(owner, draft.id)).toMatchObject({
      datePublished: null,
      offers: [{ offerStatus: "active", availability: null }],
    });
    expect(await office.asOrganizer(owner, withdrawn.id)).toMatchObject({
      offers: [{ offerStatus: "withdrawn", availability: null }],
    });
  });

  it("disappears everywhere when its time is up, but not for its orders", async () => {
    const { id: createdByUserId } = await office.colleague("staff");
    const concert = await office.concert([5], {
      musicEvent: { createdByUserId, expires: inDays(1) },
    });
    const guest = await office.guest();
    const { order } = await office.place(guest, concert, [1]);
    const isListed = async () =>
      JSON.stringify((await office.ask("publicList", undefined)).data).includes(
        concert.id,
      );
    expect(await office.asOrganizer(owner, concert.id)).toMatchObject({
      isExample: false,
      expires: expect.any(String),
    });
    expect(await isListed()).toBe(true);

    await office.sql.query(
      `update "MusicEvent" set expires = now() where id = $1`,
      [concert.uuid],
    );
    expect(await office.asOrganizer(owner, concert.id)).toBeNull();
    expect((await list(owner, "upcoming")).ids).not.toContain(concert.id);
    expect(await isListed()).toBe(false);
    const shown = await office.ask("publicOne", undefined, { id: concert.id });
    expect(shown.data).toEqual({ musicEvent: null });
    const late = await office.place(await office.guest(), concert, [1]);
    expect(late.code).toBe("notFound");
    expect((await office.pay(guest, order!.id)).order).toMatchObject({
      orderStatus: "paid",
      musicEvent: { id: concert.id },
    });
  });
});
