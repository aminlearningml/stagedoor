import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeId } from "../src/ids.ts";
import {
  addMusicGroups,
  addPerformers,
  addPlaces,
} from "../src/modules/catalog/index.ts";
import { openBoxOffice, type OrganizerConcertAnswer } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let owner: string;
let staff: string;

beforeAll(async () => {
  office = await openBoxOffice();
  owner = (await office.colleague("owner")).token;
  staff = (await office.colleague("eventManager")).token;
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
    const { token } = await office.colleague("eventManager", organizerId);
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

  it("looks the same for a wrong ID as for another organiser", async () => {
    const organizerId = await office.addOrganizer("Elsewhere");
    for (const id of [
      writeId("Organization", organizerId),
      "org_0198c2f07b3e7cc398a5b0d1f2a3c4d5",
      writeId("MusicEvent", office.organizerId),
      "nonsense",
      "",
    ]) {
      // A wrong page size is only looked at after this.
      const { code } = await office.ask("organizerList", owner, {
        organizerId: id,
        list: "upcoming",
        first: 0,
      });
      expect(code).toBe("notFound");
    }
    for (const id of ["con_0198c2f07b3e7cc398a5b0d1f2a3c4d5", "nonsense", ""]) {
      const { data, code } = await office.ask("organizerOne", owner, { id });
      expect([data, code]).toEqual([{ organizerMusicEvent: null }, undefined]);
    }
  });

  it("follows the role at each organiser, for someone who works for two", async () => {
    const second = await office.addOrganizer("Second Job");
    const { token, id } = await office.colleague("owner");
    await office.sql.query(
      `insert into "OrganizationRole" ("userId", "organizationId", "roleId", kind)
       select $1, $2, id, kind from "Role" where name = 'eventManager'`,
      [id, second],
    );
    const first = await office.concert([5]);
    const other = await office.concert([5], {
      musicEvent: { organizerId: second },
    });
    const { data } = await office.ask("currentUser", token);
    expect(data).toMatchObject({
      currentUser: {
        organizationRole: [
          { organizer: { name: "Night Owls" }, roleName: "owner" },
          { organizer: { name: "Second Job" }, roleName: "eventManager" },
        ],
      },
    });
    expect((await list(token, "upcoming", second)).ids).toEqual([other.id]);
    expect((await list(token, "upcoming")).ids).not.toContain(other.id);
    expect((await office.asOrganizer(token, first.id))?.sales.income).toBe(
      "0.00",
    );
    expect(
      (await office.asOrganizer(token, other.id))?.sales.income,
    ).toBeNull();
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
    const { data } = await office.ask("currentUser", token);
    expect(data).toMatchObject({ currentUser: { organizationRole: [] } });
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
    const organizerId = await office.addOrganizer("Next Door");
    const theirs = await office.concert([5], { musicEvent: { organizerId } });
    expect((await list(token, "upcoming", organizerId)).code).toBe("notFound");
    expect(
      (await office.ask("organizerOne", token, { id: theirs.id })).code,
    ).toBeUndefined();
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

  it("stay right while 50 guests hold, pay, let go and expire", async () => {
    const concert = await office.concert([60, 60], { shared: 90 });
    const guests = await Promise.all(
      Array.from({ length: 50 }, () => office.guest()),
    );
    const addsUp = async () => {
      const { sales, offers } = (await office.asOrganizer(owner, concert.id))!;
      expect(sales.sold + sales.held + sales.left).toBe(sales.capacity);
      const types = offers.map((one) => one.sales);
      const total = (field: "sold" | "held") =>
        types.reduce((sum, one) => sum + one[field], 0);
      expect([total("sold"), total("held")]).toEqual([sales.sold, sales.held]);
      for (const one of [sales, ...types])
        expect(Math.min(one.sold, one.held, one.left)).toBeGreaterThanOrEqual(
          0,
        );
      return sales;
    };
    const watch = { busy: true };
    const watching = (async () => {
      while (watch.busy) await addsUp();
    })();

    const placed = await Promise.all(
      guests.map((guest, index) =>
        office.place(guest, concert, index % 2 ? [1, 0] : [1, 1]),
      ),
    );
    const ids = placed.map((one) => one.order!.id);
    // A third pays, a third lets go, and the rest waits until the time is up.
    await Promise.all(
      guests.map(async (guest, index) => {
        if (index % 3 === 0) await office.pay(guest, ids[index]!);
        if (index % 3 === 1) await office.cancel(guest, ids[index]!);
      }),
    );
    const late = placed.filter((_, index) => index % 3 === 2);
    expect(await addsUp()).toMatchObject({
      held: late.reduce((sum, one) => sum + one.order!.ticketCount, 0),
    });
    await office.timeIsUp(concert);
    await office.runJob();
    watch.busy = false;
    await watching;

    const paid = placed.filter((_, index) => index % 3 === 0);
    const sold = paid.reduce((sum, one) => sum + one.order!.ticketCount, 0);
    expect(await addsUp()).toMatchObject({
      sold,
      held: 0,
      left: 90 - sold,
      incomeInCents: paid.reduce(
        (sum, one) => sum + one.order!.totalInCents,
        0,
      ),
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
  it("shows its acts, times, currency and ticket types", async () => {
    const [placeId] = await addPlaces(office.db, [
      {
        name: "The Cellar",
        streetAddress: "Street 3",
        addressLocality: "London",
        addressCountry: "GB",
        timeZone: "Europe/London",
        maximumAttendeeCapacity: 100,
      },
    ]);
    const times = {
      doorTime: inDays(9),
      startDate: inDays(10),
      endDate: inDays(11),
    };
    const concert = await office.concert([5, 5, 5], {
      musicEvent: { placeId: placeId!, ...times },
      offer: { priceCurrency: "GBP", validThrough: inDays(5) },
    });
    const [main, support] = await addMusicGroups(office.db, [
      { name: "Zinc Parade" },
      { name: "Amber Row" },
    ]);
    await addPerformers(office.db, [
      { musicEventId: concert.uuid, musicGroupId: support!, position: 2 },
      { musicEventId: concert.uuid, musicGroupId: main!, position: 1 },
    ]);
    // The dearest first in the table, and the cheapest withdrawn.
    await office.sql.query(
      `update "Offer" set "priceInCents" = 4000 - "priceInCents",
         "offerStatus" = case when name = 'Type 3' then 'withdrawn' else 'active' end
       where "musicEventId" = $1`,
      [concert.uuid],
    );
    expect(await office.asOrganizer(owner, concert.id)).toMatchObject({
      id: concert.id,
      version: 1,
      eventStatus: "scheduled",
      isExample: true,
      expires: null,
      hasStarted: false,
      doorTime: times.doorTime.toISOString(),
      startDate: times.startDate.toISOString(),
      endDate: times.endDate.toISOString(),
      location: { name: "The Cellar" },
      organizer: { name: "Night Owls" },
      performer: [{ name: "Zinc Parade" }, { name: "Amber Row" }],
      priceCurrency: "GBP",
      offers: [
        { id: concert.offers[2], price: "8.50", offerStatus: "withdrawn" },
        { id: concert.offers[1], price: "19.00", priceCurrency: "GBP" },
        {
          id: concert.offers[0],
          price: "29.50",
          validFrom: expect.any(String),
          validThrough: expect.any(String),
        },
      ],
    });
  });

  it("gives each ticket type the label that customers see", async () => {
    for (const [expected, options] of [
      ["inStock", {}],
      ["salePaused", { offer: { offerStatus: "paused" } }],
      ["onSaleLater", { offer: { validFrom: inDays(1) } }],
      ["saleEnded", { offer: { validThrough: inDays(-0.5) } }],
      ["saleEnded", { musicEvent: { startDate: inDays(-1) } }],
      ["saleEnded", { musicEvent: { eventStatus: "cancelled" } }],
      ["salePaused", { musicEvent: { eventStatus: "postponed" } }],
    ] as const) {
      const { id } = await office.concert([50], options);
      const { data } = await office.ask("publicOne", undefined, { id });
      const shown = await office.asOrganizer(owner, id);
      expect(shown?.offers[0]?.availability).toBe(expected);
      expect(data).toMatchObject({
        musicEvent: { offers: [{ availability: expected }] },
      });
    }
    // Held by someone else: a customer can't buy it now.
    const last = await office.concert([1]);
    await office.place(await office.guest(), last, [1]);
    expect((await office.asOrganizer(owner, last.id))?.offers[0]).toMatchObject(
      { availability: "soldOut", sales: { held: 1, left: 0 } },
    );
  });

  it("leaves the list of drafts when its time is up", async () => {
    const { id: createdByUserId } = await office.colleague("eventManager");
    const make = async (expires: Date) =>
      (
        await office.concert([5], {
          musicEvent: { datePublished: null, createdByUserId, expires },
        })
      ).id;
    const gone = await make(inDays(-0.001));
    const stays = await make(inDays(0.001));
    const { ids } = await list(staff, "draft");
    expect(ids).toContain(stays);
    expect(ids).not.toContain(gone);
    expect(await office.asOrganizer(staff, gone)).toBeNull();
  });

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
    const { id: createdByUserId } = await office.colleague("eventManager");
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
