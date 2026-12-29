import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readId, writeId } from "../src/ids.ts";
import { addMusicGroups, addPlaces } from "../src/modules/catalog/index.ts";
import { openBoxOffice, type OrganizerConcertAnswer } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let owner: string;
let staff: string;
let artists: string[];
let london: string;

beforeAll(async () => {
  office = await openBoxOffice();
  owner = (await office.colleague("owner")).token;
  staff = (await office.colleague("eventManager")).token;
  artists = (
    await addMusicGroups(office.db, [
      { name: "Zinc Parade" },
      { name: "Amber Row" },
    ])
  ).map((id) => writeId("MusicGroup", id));
  [london] = (await addPlaces(office.db, [
    {
      name: "The Wharf",
      streetAddress: "Street 2",
      addressLocality: "London",
      addressCountry: "GB",
      timeZone: "Europe/London",
      maximumAttendeeCapacity: 100,
    },
  ])) as [string];
});
afterAll(() => office.close());

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString();

const standing = () => ({
  name: "Standing",
  priceInCents: 2500,
  capacity: 80,
  validFrom: inDays(-1),
});
const plan = (change: object = {}) => ({
  performerIds: artists,
  placeId: writeId("Place", office.placeId),
  startDate: inDays(30),
  capacity: 100,
  offers: [standing(), { ...standing(), name: "VIP", priceInCents: 9000 }],
  ...change,
});

type Change = "create" | "update" | "delete" | "publish" | "pause" | "resume";

async function send(change: Change, token: string | undefined, input: object) {
  const { data, code, field } = await office.ask(change, token, { input });
  const answer = data && Object.values(data)[0];
  return { code, field, concert: answer as OrganizerConcertAnswer };
}

/** By default at an organiser of its own, so that the limit of 15 doesn't remove it. */
async function newOrganizer() {
  const uuid = await office.addOrganizer("Fresh Air");
  return {
    uuid,
    id: writeId("Organization", uuid),
    owner: (await office.colleague("owner", uuid)).token,
  };
}

const make = async (change = {}) => {
  const { concert, code, field } = await send("create", staff, {
    organizerId: writeId("Organization", office.organizerId),
    musicEvent: plan(change),
  });
  expect([code, field]).toEqual([undefined, undefined]);
  return concert;
};
const ref = ({ id, version }: OrganizerConcertAnswer) => ({
  musicEventId: id,
  version,
});
const makePublished = async (change = {}) => {
  const { concert, code } = await send(
    "publish",
    owner,
    ref(await make(change)),
  );
  expect(code).toBeUndefined();
  return concert;
};

const entries = async (id: string) =>
  (
    await office.sql.query<{ action: string }>(
      `select action from "AuditEntry" where "subjectId" = $1 order by id`,
      [readId(id.startsWith("con_") ? "MusicEvent" : "Offer", id)],
    )
  ).rows.map((row) => row.action);

describe("a draft", () => {
  it("is saved with everything that was filled in", async () => {
    const times = { doorTime: inDays(29.9), endDate: inDays(30.1) };
    const made = await make(times);
    expect(made).toMatchObject({
      name: "Zinc Parade",
      version: 1,
      eventStatus: "scheduled",
      datePublished: null,
      isExample: false,
      ...times,
      performer: [{ name: "Zinc Parade" }, { name: "Amber Row" }],
      location: { name: "The Hall" },
      priceCurrency: "EUR",
      offers: [
        {
          name: "Standing",
          price: "25.00",
          priceCurrency: "EUR",
          validThrough: null,
          offerStatus: "active",
          availability: null,
          sales: { capacity: 80, sold: 0, held: 0, left: 80 },
        },
        { name: "VIP", price: "90.00" },
      ],
      sales: { capacity: 100, left: 100, income: null },
    });
    const hours = (Date.parse(made.expires!) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    expect(await office.asOrganizer(staff, made.id)).toEqual(made);
  });

  it("changes completely, as often as needed", async () => {
    const made = await make({ doorTime: inDays(29.9) });
    const { concert } = await send("update", staff, {
      ...ref(made),
      musicEvent: plan({
        performerIds: [artists[1]],
        capacity: 60,
        offers: [{ ...standing(), name: "Child", capacity: 60 }],
      }),
    });
    expect(concert).toMatchObject({
      id: made.id,
      name: "Amber Row",
      version: 2,
      doorTime: null,
      performer: [{ name: "Amber Row" }],
      offers: [{ name: "Child", sales: { capacity: 60, left: 60 } }],
      sales: { capacity: 60, left: 60 },
    });
    const empty = await send("update", owner, {
      ...ref(concert),
      musicEvent: plan({ offers: [] }),
    });
    expect(empty.concert).toMatchObject({
      version: 3,
      offers: [],
      sales: { capacity: 100, left: 100 },
      expires: made.expires,
    });
  });

  it("is deleted with all that belongs to it", async () => {
    const made = await make();
    expect((await send("delete", staff, ref(made))).concert).toBe(made.id);
    expect(await office.asOrganizer(staff, made.id)).toBeNull();
    for (const table of ["Offer", "Stock", "StockPool", "MusicEventPerformer"])
      expect(
        (
          await office.sql.query(
            `select 1 from "${table}" where "musicEventId" = $1`,
            [readId("MusicEvent", made.id)],
          )
        ).rowCount,
      ).toBe(0);
    expect((await send("delete", staff, ref(made))).code).toBe("notFound");
  });

  it("says which field is wrong, and saves nothing", async () => {
    const before = await office.sql.query(`select 1 from "MusicEvent"`);
    for (const [field, change] of [
      ["performerIds.0", { performerIds: ["art_nonsense"] }],
      ["performerIds.0", { performerIds: [plan().placeId] }],
      ["placeId", { placeId: "ven_0198c2f07b3e7cc398a5b0d1f2a3c4d5" }],
      ["capacity", { capacity: 1001 }],
      ["offers.0.capacity", { offers: [{ ...standing(), capacity: 101 }] }],
      // Not a moment in UTC: refused before we look at the fields.
      [undefined, { startDate: "2027-07-10T18:00:00" }],
    ] as const) {
      const answer = await send("create", staff, {
        organizerId: writeId("Organization", office.organizerId),
        musicEvent: plan(change),
      });
      expect([answer.code, answer.field]).toEqual(["invalidInput", field]);
    }
    const after = await office.sql.query(`select 1 from "MusicEvent"`);
    expect(after.rowCount).toBe(before.rowCount);
  });

  it("stays as it was when a change of it is refused", async () => {
    const made = await make();
    const { concert: saved } = await send("update", staff, {
      ...ref(made),
      musicEvent: plan({ capacity: 90 }),
    });
    const wrong = await send("update", staff, {
      ...ref(saved),
      musicEvent: plan({ offers: [{ ...standing(), priceInCents: 99 }] }),
    });
    expect([wrong.code, wrong.field]).toEqual([
      "invalidInput",
      "offers.0.priceInCents",
    ]);
    // The version goes before the input, so this capacity is not looked at.
    const old = { ...ref(made), musicEvent: plan({ capacity: 0 }) };
    expect((await send("update", staff, old)).code).toBe("changedMeanwhile");
    for (const change of ["delete", "publish"] as const)
      expect((await send(change, owner, ref(made))).code).toBe(
        "changedMeanwhile",
      );
    expect(await office.asOrganizer(staff, made.id)).toEqual(saved);
    expect(await entries(made.id)).toEqual([
      "MusicEvent.created",
      "MusicEvent.updated",
    ]);
  });

  it("has its prices in the currency of its venue, also after moving", async () => {
    const { concert } = await send("update", staff, {
      ...ref(await make()),
      musicEvent: plan({ placeId: writeId("Place", london) }),
    });
    expect(concert).toMatchObject({
      location: { name: "The Wharf" },
      priceCurrency: "GBP",
      offers: [{ priceCurrency: "GBP" }, { priceCurrency: "GBP" }],
    });
  });

  it("is refused without a field when a number can't be read", async () => {
    for (const priceInCents of [2500.5, 3_000_000_000, null]) {
      const { code, field } = await send("create", staff, {
        organizerId: writeId("Organization", office.organizerId),
        musicEvent: plan({ offers: [{ ...standing(), priceInCents }] }),
      });
      expect([code, field]).toEqual(["invalidInput", undefined]);
    }
  });

  it("can't be seen or bought by customers", async () => {
    const made = await make();
    const guest = await office.guest();
    const { data } = await office.ask("publicOne", guest, { id: made.id });
    expect(data).toEqual({ musicEvent: null });
    const listed = await office.ask("publicList", guest);
    expect(JSON.stringify(listed.data)).not.toContain(made.id);
    const offers = made.offers.map((one) => one.id);
    const placed = await office.place(guest, { id: made.id, offers }, [1]);
    expect(placed.code).toBe("notFound");
  });
});

describe("publishing", () => {
  it("puts the concert on sale for guests, and counts what they buy", async () => {
    const made = await makePublished();
    expect(made).toMatchObject({
      version: 1,
      datePublished: expect.any(String),
      offers: [{ availability: "inStock" }, { availability: "inStock" }],
    });
    const guest = await office.guest();
    const listed = await office.ask("publicList", guest);
    expect(JSON.stringify(listed.data)).toContain(made.id);
    const offers = made.offers.map((one) => one.id);
    const { order } = await office.place(guest, { id: made.id, offers }, [2]);
    expect(await office.asOrganizer(owner, made.id)).toMatchObject({
      sales: { sold: 0, held: 2, left: 98, income: "0.00" },
    });
    await office.pay(guest, order!.id);
    expect(await office.asOrganizer(owner, made.id)).toMatchObject({
      sales: { sold: 2, held: 0, left: 98, income: "50.00" },
    });
  });

  it("lets search find it by artist and venue, and not before", async () => {
    const made = await make();
    const finds = async (search: string) =>
      JSON.stringify(
        (await office.ask("publicSearch", undefined, { search })).data,
      ).includes(made.id);
    const searches = ["zinc parade", "amber", "the hall", "amsterdam"];
    for (const search of searches) expect(await finds(search)).toBe(false);
    const { concert } = await send("publish", owner, ref(made));
    for (const search of searches) expect(await finds(search)).toBe(true);
    expect(await finds("somebody else")).toBe(false);
    // It still disappears 24 hours after it was made.
    expect(concert.expires).toBe(made.expires);
  });

  it("doesn't open a sale that starts later", async () => {
    const made = await makePublished({
      offers: [{ ...standing(), validFrom: inDays(1) }],
    });
    expect(made.offers[0]?.availability).toBe("onSaleLater");
    const concert = { id: made.id, offers: [made.offers[0]!.id] };
    const { code } = await office.place(await office.guest(), concert, [1]);
    expect(code).toBe("notForSale");
  });

  it("lets all ticket types share the places of the concert", async () => {
    const type = { ...standing(), capacity: 5 };
    const made = await makePublished({
      capacity: 6,
      offers: [type, { ...type, name: "VIP" }],
    });
    const concert = { id: made.id, offers: made.offers.map((one) => one.id) };
    await office.place(await office.guest(), concert, [4]);
    expect(await office.asOrganizer(staff, made.id)).toMatchObject({
      sales: { capacity: 6, sold: 0, held: 4, left: 2 },
      offers: [
        { sales: { capacity: 5, held: 4, left: 1 } },
        { sales: { capacity: 5, held: 0, left: 2 } },
      ],
    });
    const { code } = await office.place(await office.guest(), concert, [0, 3]);
    expect(code).toBe("soldOut");
  });

  it("twice changes nothing, whatever version the retry carries", async () => {
    const made = await makePublished();
    const again = await send("publish", owner, { ...ref(made), version: 7 });
    expect([again.code, again.concert]).toEqual([undefined, made]);
    expect(await entries(made.id)).toEqual([
      "MusicEvent.created",
      "MusicEvent.published",
    ]);
  });

  it("is refused without a sale that can still happen", async () => {
    const ended = { validFrom: inDays(-2), validThrough: inDays(-1) };
    const started = await make();
    await office.sql.query(
      `update "MusicEvent" set "startDate" = now() where id = $1`,
      [readId("MusicEvent", started.id)],
    );
    for (const draft of [
      await make({ offers: [] }),
      await make({ offers: [{ ...standing(), ...ended }] }),
      started,
    ]) {
      expect((await send("publish", owner, ref(draft))).code).toBe("notReady");
      expect(await entries(draft.id)).toEqual(["MusicEvent.created"]);
    }
  });

  it("ends every change of the concert itself", async () => {
    const made = await makePublished();
    const input = { ...ref(made), version: 9 };
    const update = { ...input, musicEvent: plan({ capacity: 0 }) };
    expect((await send("update", owner, update)).code).toBe("alreadyPublished");
    expect((await send("delete", owner, input)).code).toBe("alreadyPublished");
  });
});

describe("pausing", () => {
  it("stops new holds of that type only, and lets a held ticket be paid", async () => {
    const made = await makePublished();
    const concert = { id: made.id, offers: made.offers.map((one) => one.id) };
    const [offerId] = concert.offers;
    const [holder, late] = [await office.guest(), await office.guest()];
    const { order } = await office.place(holder, concert, [1]);

    const paused = await send("pause", staff, { offerId });
    expect(paused.concert).toMatchObject({
      offers: [
        { offerStatus: "paused", availability: "salePaused" },
        { offerStatus: "active", availability: "inStock" },
      ],
    });
    expect((await office.place(late, concert, [1])).code).toBe("notForSale");
    expect((await office.place(late, concert, [0, 1])).code).toBeUndefined();
    expect((await office.pay(holder, order!.id)).order?.orderStatus).toBe(
      "paid",
    );

    await send("pause", staff, { offerId });
    await send("resume", staff, { offerId });
    await send("resume", staff, { offerId });
    expect(await entries(offerId!)).toEqual(["Offer.paused", "Offer.resumed"]);
    const next = await office.guest();
    expect((await office.place(next, concert, [1])).code).toBeUndefined();
  });

  it("is refused for a draft, and resuming for a withdrawn type", async () => {
    const draft = await make();
    const offerId = draft.offers[0]!.id;
    for (const change of ["pause", "resume"] as const)
      expect((await send(change, owner, { offerId })).code).toBe(
        "notPublished",
      );
    await send("publish", owner, ref(draft));
    await office.sql.query(
      `update "Offer" set "offerStatus" = 'withdrawn' where id = $1`,
      [readId("Offer", offerId)],
    );
    expect((await send("resume", owner, { offerId })).code).toBe("notForSale");
    const paused = await send("pause", owner, { offerId });
    expect(paused.concert.offers[0]?.offerStatus).toBe("withdrawn");
    expect(await entries(offerId)).toEqual([]);
  });
});

/** Every change, for a concert of this kind. Its input is wrong on purpose. */
const changesOf = (
  organizerId: string,
  id: string,
  offerId: string,
): [Change, object][] => {
  const wrong = { musicEventId: id, version: 99 };
  const musicEvent = plan({ capacity: 0 });
  return [
    ["create", { organizerId, musicEvent }],
    ["update", { ...wrong, musicEvent }],
    ["delete", wrong],
    ["publish", wrong],
    ["pause", { offerId }],
    ["resume", { offerId }],
  ];
};

describe("who may change what", () => {
  it("needs a dashboard session, a colleague and a role, in that order", async () => {
    const made = await make();
    const ours = writeId("Organization", office.organizerId);
    const changes = changesOf(ours, made.id, made.offers[0]!.id);
    await office.sql.query(
      `insert into "Role" (name, kind) values ('door', 'organizer')`,
    );
    const outsider = (await newOrganizer()).owner;
    const door = (await office.colleague("door")).token;
    const ended = await office.colleague("owner");
    await office.sql.query(
      `update "OrganizationRole" set "dateEnded" = now() where "userId" = $1`,
      [ended.id],
    );
    for (const [token, expected] of [
      [undefined, "unauthenticated"],
      [await office.guest(), "unauthenticated"],
      [outsider, "notFound"],
      [ended.token, "notFound"],
      [door, "forbidden"],
    ] as const)
      for (const [change, input] of changes)
        expect([change, (await send(change, token, input)).code]).toEqual([
          change,
          expected,
        ]);
    expect(await entries(made.id)).toEqual(["MusicEvent.created"]);
    // An event manager may publish (RFC-007).
    expect((await send("publish", staff, ref(made))).code).toBeUndefined();
  });

  it("stops when the session is signed out or 12 hours old", async () => {
    const made = await make();
    const ours = writeId("Organization", office.organizerId);
    const [left, late] = [
      await office.colleague("owner"),
      await office.colleague("owner"),
    ];
    await office.ask("signOut", left.token);
    await office.sql.query(
      `update "Session" set expires = now() where "userId" = $1`,
      [late.id],
    );
    for (const { token } of [left, late])
      for (const [change, input] of changesOf(
        ours,
        made.id,
        made.offers[0]!.id,
      ))
        expect((await send(change, token, input)).code).toBe("unauthenticated");
    expect(await office.asOrganizer(staff, made.id)).toEqual(made);
  });

  it("follows the role at the organiser of the concert", async () => {
    const at = await newOrganizer();
    const both = await office.colleague("owner");
    await office.sql.query(
      `insert into "OrganizationRole" ("userId", "organizationId", "roleId", kind)
       select $1, $2, id, kind from "Role" where name = 'eventManager'`,
      [both.id, at.uuid],
    );
    const { concert } = await send("create", both.token, {
      organizerId: at.id,
      musicEvent: plan(),
    });
    expect(concert.sales.income).toBeNull();
    const theirs = await send("publish", both.token, ref(concert));
    expect(theirs.code).toBeUndefined();
    expect(theirs.concert.sales.income).toBeNull();
    const ours = await send("publish", both.token, ref(await make()));
    expect(ours.concert.sales.income).toBe("0.00");
  });

  it("finds nothing for an ID that is wrong or gone", async () => {
    const gone = await make();
    await office.sql.query(
      `update "MusicEvent" set expires = now() where id = $1`,
      [readId("MusicEvent", gone.id)],
    );
    for (const [org, id, offerId] of [
      ["org_x", gone.id, gone.offers[0]!.id],
      [gone.id, "con_x", "typ_x"],
      ["", gone.offers[0]!.id, gone.id],
    ] as const)
      for (const [change, input] of changesOf(org, id, offerId))
        expect((await send(change, owner, input)).code).toBe("notFound");
  });

  it("keeps our examples as they are, also as a draft", async () => {
    for (const datePublished of [new Date(), null]) {
      const example = await office.concert([5], {
        musicEvent: { datePublished },
      });
      const before = await office.asOrganizer(owner, example.id);
      const [, ...changes] = changesOf("", example.id, example.offers[0]!);
      for (const [change, input] of changes)
        expect((await send(change, owner, input)).code).toBe("exampleConcert");
      expect(await office.asOrganizer(owner, example.id)).toEqual(before);
    }
  });
});

describe("two people at once", () => {
  it("can't overwrite each other's change", async () => {
    const made = await make();
    const answers = await Promise.all(
      [10, 20, 30, 40].map((capacity) =>
        send("update", staff, {
          ...ref(made),
          musicEvent: plan({ capacity, offers: [] }),
        }),
      ),
    );
    const codes = answers.map((one) => one.code);
    expect(codes.filter((code) => code === undefined)).toHaveLength(1);
    expect(codes.filter((code) => code === "changedMeanwhile")).toHaveLength(3);
    const winner = answers.find((one) => !one.code)!.concert;
    expect(await office.asOrganizer(staff, made.id)).toEqual(winner);
  });

  it("publish or pause it once, and both succeed", async () => {
    const made = await make();
    const offerId = made.offers[0]!.id;
    for (const [change, input] of [
      ["publish", ref(made)],
      ["pause", { offerId }],
      ["resume", { offerId }],
    ] as const) {
      const answers = await Promise.all(
        [1, 2, 3, 4].map(() => send(change, owner, input)),
      );
      expect(answers.map((one) => one.code)).toEqual(Array(4).fill(undefined));
    }
    expect(await entries(made.id)).toEqual([
      "MusicEvent.created",
      "MusicEvent.published",
    ]);
    expect(await entries(offerId)).toEqual(["Offer.paused", "Offer.resumed"]);
  });

  it("can pause and buy: every ticket that is held can still be paid", async () => {
    const made = await makePublished();
    const concert = { id: made.id, offers: made.offers.map((one) => one.id) };
    const guests = await Promise.all(
      Array.from({ length: 20 }, () => office.guest()),
    );
    const buying = guests.map((guest) => office.place(guest, concert, [1]));
    const paused = await send("pause", staff, { offerId: concert.offers[0] });
    expect(paused.code).toBeUndefined();
    const placed = await Promise.all(buying);
    let sold = 0;
    for (const [index, { order, code }] of placed.entries()) {
      if (!order) {
        expect(code).toBe("notForSale");
        continue;
      }
      const paid = await office.pay(guests[index], order.id);
      expect(paid.order?.orderStatus).toBe("paid");
      sold += 1;
    }
    expect(await office.asOrganizer(owner, made.id)).toMatchObject({
      sales: { sold, held: 0, left: 100 - sold, incomeInCents: sold * 2500 },
      offers: [{ offerStatus: "paused" }, { offerStatus: "active" }],
    });
  });

  it("don't let a customer wait for a change in the dashboard", async () => {
    const made = await makePublished();
    const concert = { id: made.id, offers: made.offers.map((one) => one.id) };
    const guest = await office.guest();
    // What a pause has locked just before it is saved.
    await office.sql.query("begin");
    try {
      await office.sql.query(
        `select 1 from "MusicEvent" where id = $1 for update`,
        [readId("MusicEvent", made.id)],
      );
      await office.sql.query(
        `update "Offer" set "offerStatus" = 'paused' where id = $1`,
        [readId("Offer", concert.offers[0]!)],
      );
      const { order, code } = await office.place(guest, concert, [1]);
      expect(code).toBeUndefined();
      const paid = await office.pay(guest, order!.id);
      expect(paid.order?.orderStatus).toBe("paid");
    } finally {
      await office.sql.query("rollback");
    }
  });

  it("say that the draft changed, also when a colleague moves it to another venue", async () => {
    const made = await make();
    const id = readId("MusicEvent", made.id);
    // Holds the concert, as a colleague who is saving it does.
    await office.sql.query("begin");
    await office.sql.query(
      `update "MusicEvent" set version = 2, "placeId" = $2 where id = $1`,
      [id, london],
    );
    const waiting = send("publish", owner, ref(made));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await office.sql.query("commit");
    expect((await waiting).code).toBe("changedMeanwhile");
  });

  it("never change a concert after it is published", async () => {
    const at = await newOrganizer();
    for (let round = 0; round < 25; round += 1) {
      const { concert: made } = await send("create", at.owner, {
        organizerId: at.id,
        musicEvent: plan(),
      });
      const [updated, published, deleted] = await Promise.all([
        send("update", at.owner, {
          ...ref(made),
          musicEvent: plan({ capacity: 90 }),
        }),
        send("publish", at.owner, ref(made)),
        round % 2
          ? send("delete", at.owner, ref(made))
          : Promise.resolve(undefined),
      ]);
      const after = await office.asOrganizer(at.owner, made.id);
      // They all carry the same version, so exactly one of them wins.
      const all = [updated, published, ...(deleted ? [deleted] : [])];
      expect(all.filter((one) => !one.code)).toHaveLength(1);
      if (deleted && !deleted.code) expect(after).toBeNull();
      else expect(after).toEqual((updated.code ? published : updated).concert);
    }
  });
});

describe("the limit of 15", () => {
  it("lets the oldest disappear, but never an example or its orders", async () => {
    const at = await newOrganizer();
    const example = await office.concert([5], {
      musicEvent: { organizerId: at.uuid },
    });
    const elsewhere = await make();
    const add = async () =>
      (
        await send("create", at.owner, {
          organizerId: at.id,
          musicEvent: plan(),
        })
      ).concert;
    const first = await add();
    const second = await add();
    await send("publish", at.owner, ref(first));
    const guest = await office.guest();
    const { order } = await office.place(
      guest,
      { id: first.id, offers: first.offers.map((one) => one.id) },
      [1],
    );
    for (let count = 2; count < 15; count += 1) await add();
    expect(await office.asOrganizer(at.owner, first.id)).not.toBeNull();

    await add();
    expect(await office.asOrganizer(at.owner, first.id)).toBeNull();
    for (const { id } of [second, example])
      expect(await office.asOrganizer(at.owner, id)).not.toBeNull();
    expect(await office.asOrganizer(staff, elsewhere.id)).not.toBeNull();
    expect((await office.pay(guest, order!.id)).order).toMatchObject({
      orderStatus: "paid",
      musicEvent: { id: first.id },
    });
  });

  it("holds when many make a concert at the same moment", async () => {
    const at = await newOrganizer();
    const answers = await Promise.all(
      Array.from({ length: 30 }, () =>
        send("create", at.owner, { organizerId: at.id, musicEvent: plan() }),
      ),
    );
    expect(answers.filter((one) => one.code)).toEqual([]);
    await send("create", at.owner, { organizerId: at.id, musicEvent: plan() });
    const { rows } = await office.sql.query(
      `select count(*)::int as count from "MusicEvent" where "organizerId" = $1 and expires > now()`,
      [at.uuid],
    );
    expect(rows).toEqual([{ count: 15 }]);
  });
});

describe("a concert that is gone", () => {
  it("stays in the orders of its guests, who can retry and let go", async () => {
    const made = await makePublished();
    const concert = { id: made.id, offers: made.offers.map((one) => one.id) };
    const guest = await office.guest();
    const key = randomUUID();
    const { order } = await office.place(guest, concert, [2], key);
    await office.sql.query(
      `update "MusicEvent" set expires = now() where id = $1`,
      [readId("MusicEvent", made.id)],
    );
    const shown = { id: order!.id, musicEvent: { id: made.id } };
    const again = await office.place(guest, concert, [2], key);
    expect(again.order).toMatchObject(shown);
    const opened = await office.ask("order", guest, { id: order!.id });
    expect(opened.order).toMatchObject(shown);
    const all = await office.ask("orders", guest);
    expect(all.orders?.orders).toMatchObject([shown]);
    const cancelled = await office.cancel(guest, order!.id);
    expect(cancelled.order?.orderStatus).toBe("cancelled");
  });
});

describe("the choices for the form", () => {
  it("are there for everybody, by name", async () => {
    const { data } = await office.ask("choices", undefined);
    expect(data).toMatchObject({
      places: [
        { name: "The Hall", priceCurrency: "EUR" },
        { name: "The Wharf", priceCurrency: "GBP" },
      ],
      musicGroups: [{ name: "Amber Row" }, { name: "Zinc Parade" }],
      offerNames: [
        "Standing",
        "Early bird",
        "Late entry",
        "Child",
        "Student",
        "Balcony",
        "VIP",
      ],
    });
  });
});

/** What the answer to this request says about caching it. */
const cacheOf = async (body: object) => {
  const response = await fetch(office.api, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-app-key": "test-app-key",
      authorization: `Bearer ${owner}`,
    },
    body: JSON.stringify(body),
  });
  return response.headers.get("cache-control");
};

describe("what may be cached", () => {
  it("is the choices for everybody, and never a concert in the dashboard", async () => {
    const { id } = await make();
    expect(await cacheOf({ id: "choices" })).toBe("max-age=10, public");
    expect(await cacheOf({ id: "organizerOne", variables: { id } })).toBe(
      "no-store",
    );
  });
});

describe("the audit log", () => {
  it("says who did what, for which organiser", async () => {
    const { id, token } = await office.colleague("eventManager");
    const { concert } = await send("create", token, {
      organizerId: writeId("Organization", office.organizerId),
      musicEvent: plan(),
    });
    await send("update", token, { ...ref(concert), musicEvent: plan() });
    await send("delete", token, { musicEventId: concert.id, version: 2 });
    const { rows } = await office.sql.query(
      `select "actorKind", "organizationId", action, "subjectKind", "subjectId"
       from "AuditEntry" where "actorUserId" = $1 order by id`,
      [id],
    );
    expect(rows).toEqual(
      ["created", "updated", "deleted"].map((what) => ({
        actorKind: "user",
        organizationId: office.organizerId,
        action: `MusicEvent.${what}`,
        subjectKind: "MusicEvent",
        subjectId: readId("MusicEvent", concert.id),
      })),
    );
  });

  it("never holds a password, a token or an address", async () => {
    const person = await office.colleague("owner");
    const { concert } = await send("create", person.token, {
      organizerId: writeId("Organization", office.organizerId),
      musicEvent: plan(),
    });
    await send("publish", person.token, ref(concert));
    await send("pause", person.token, { offerId: concert.offers[0]!.id });
    const { rows } = await office.sql.query(
      `select * from "AuditEntry" where "actorUserId" = $1`,
      [person.id],
    );
    expect(rows).toHaveLength(3);
    const text = JSON.stringify(rows);
    for (const secret of [person.passphrase, person.token, person.email])
      expect(text).not.toContain(secret);
  });
});
