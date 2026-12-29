import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDatabase, type Db } from "../src/database.ts";
import {
  addMusicEvents,
  addMusicGroups,
  addOffers,
  addPerformers,
  addPlaces,
} from "../src/modules/catalog/index.ts";
import { readId, writeId } from "../src/ids.ts";
import { addOrganizations } from "../src/modules/identity/index.ts";
import { addStock, addStockPools } from "../src/modules/inventory/index.ts";
import { createServer } from "../src/server.ts";
import { fakeOutside } from "./fake-outside.ts";
import { freshDatabase } from "./fresh-database.ts";

const fields =
  "id name eventStatus hasStarted startDate organizer { name } performer { name } availability lowPrice offers { name availability }";
const knownQueries = {
  list: `query($search: String, $first: Int, $after: String) { musicEvents(search: $search, first: $first, after: $after) { musicEvents { ${fields} } nextCursor } }`,
  one: `query($id: ID!) { musicEvent(id: $id) { ${fields} } }`,
};

interface Concert {
  id: string;
  name: string;
  performer: { name: string }[];
  organizer: { name: string };
  availability: string | null;
  lowPrice: string | null;
  offers: { name: string; availability: string }[];
  hasStarted: boolean;
}

interface Answer {
  data?: {
    musicEvents?: { musicEvents: Concert[]; nextCursor: string | null };
    musicEvent?: Concert | null;
  } | null;
  errors?: { extensions: { code: string } }[];
}

let db: Db;
let close: () => Promise<void>;
let url: string;
let organizerId: string;
let placeId: string;

beforeAll(async () => {
  const fresh = await freshDatabase();
  const database = connectDatabase(fresh.url);
  db = database.db;
  [organizerId] = (await addOrganizations(db, [{ name: "Night Owls" }])) as [
    string,
  ];
  [placeId] = (await addPlaces(db, [
    {
      name: "Café Étoile",
      streetAddress: "Street 1",
      addressLocality: "Zürich",
      addressCountry: "CH",
      timeZone: "Europe/Zurich",
      maximumAttendeeCapacity: 1000,
    },
  ])) as [string];
  const app = await createServer({
    ...fakeOutside(),
    appKey: "test-app-key",
    db,
    checks: {
      database: () => database.ping(),
      worker: async () => {},
      paymentSimulator: async () => {},
      emailSimulator: async () => {},
    },
    knownQueries,
  });
  const server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/graphql`;
  close = async () => {
    server.close();
    await database.close();
    await fresh.drop();
  };
});

afterAll(() => close());

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

interface Ticket {
  name?: string;
  left?: number;
  cents?: number;
  from?: number;
  through?: number;
  status?: "active" | "paused" | "withdrawn";
}

/** One concert, by its readable ID. All its tickets share one pool of places. */
async function concert(
  name: string,
  plan: {
    start?: Date;
    published?: Date | null;
    status?: "scheduled" | "cancelled" | "postponed";
    shared?: number;
    tickets?: Ticket[];
    performers?: string[];
    venue?: string;
  } = {},
): Promise<string> {
  const [musicEventId] = (await addMusicEvents(db, [
    {
      name,
      organizerId,
      placeId: plan.venue ?? placeId,
      startDate: plan.start ?? inDays(30),
      datePublished: plan.published === undefined ? inDays(-1) : plan.published,
      eventStatus: plan.status ?? "scheduled",
      isListed: true,
    },
  ])) as [string];
  const groups = await addMusicGroups(
    db,
    (plan.performers ?? [`${name} band`]).map((one) => ({ name: one })),
  );
  await addPerformers(
    db,
    groups
      .map((musicGroupId, position) => ({
        musicEventId,
        musicGroupId,
        position,
      }))
      .toReversed(),
  );
  const [stockPoolId] = (await addStockPools(db, [
    {
      musicEventId,
      name: "Floor",
      capacity: 1000,
      available: plan.shared ?? 1000,
    },
  ])) as [string];
  const tickets = plan.tickets ?? [{}];
  const offerIds = await addOffers(
    db,
    tickets.map((ticket, index) => ({
      musicEventId,
      name: ticket.name ?? `Ticket ${index}`,
      priceInCents: ticket.cents ?? 2000,
      priceCurrency: "CHF",
      validFrom: inDays(ticket.from ?? -10),
      validThrough:
        ticket.through === undefined ? null : inDays(ticket.through),
      offerStatus: ticket.status ?? "active",
    })),
  );
  await addStock(
    db,
    tickets.map((ticket, index) => ({
      offerId: offerIds[index] as string,
      musicEventId,
      stockPoolId,
      capacity: 1000,
      available: ticket.left ?? 500,
    })),
  );
  return writeId("MusicEvent", musicEventId);
}

async function ask(id: keyof typeof knownQueries, variables = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-app-key": "test-app-key",
    },
    body: JSON.stringify({ id, variables }),
  });
  return (await response.json()) as Answer;
}

const list = async (variables = {}) =>
  (await ask("list", variables)).data!.musicEvents!;
const names = async (search: string) =>
  (await list({ search })).musicEvents.map((one) => one.name);
const one = async (id: string) => (await ask("one", { id })).data!.musicEvent;

describe("the labels", () => {
  it.each([
    [11, "inStock"],
    [10, "limitedAvailability"],
    [1, "limitedAvailability"],
    [0, "soldOut"],
  ])("says for %i places left: %s", async (left, label) => {
    for (const [index, plan] of [
      { tickets: [{ left }] },
      // The shared places are the lower counter.
      { shared: left, tickets: [{}, {}] },
    ].entries()) {
      const found = await one(await concert(`Count ${left} ${index}`, plan));
      expect(found?.availability).toBe(label);
      for (const offer of found!.offers) expect(offer.availability).toBe(label);
    }
  });

  it("adds up the ticket types of a concert for its own label", async () => {
    const few = await concert("Sum ten", {
      tickets: [{ left: 5 }, { left: 5 }],
    });
    const more = await concert("Sum eleven", {
      tickets: [{ left: 6 }, { left: 5 }],
    });
    expect((await one(few))?.availability).toBe("limitedAvailability");
    expect((await one(more))?.availability).toBe("inStock");
  });

  it("gives each ticket type the first label that fits", async () => {
    const id = await concert("Order of labels", {
      tickets: [
        { name: "a", through: -1, from: -5, left: 0, status: "paused" },
        { name: "b", from: 5, left: 0, status: "paused" },
        { name: "c", left: 0, status: "paused" },
        { name: "d", left: 3, status: "paused" },
        { name: "e", status: "withdrawn" },
      ],
    });
    const found = await one(id);
    expect(
      Object.fromEntries(
        found!.offers.map((offer) => [offer.name, offer.availability]),
      ),
    ).toEqual({
      a: "saleEnded",
      b: "onSaleLater",
      c: "soldOut",
      d: "salePaused",
    });
  });

  it("says that the sale ended for a cancelled concert, which stays in the list", async () => {
    await concert("Called off", { status: "cancelled" });
    const [found] = (await list({ search: "called off" })).musicEvents;
    expect(found).toMatchObject({
      eventStatus: "cancelled",
      offers: [{ availability: "saleEnded" }],
    });
  });

  it("drops a concert that has started from the list, but still opens its page", async () => {
    const id = await concert("Already begun", { start: inDays(-0.01) });
    expect(await names("already begun")).toEqual([]);
    expect(await one(id)).toMatchObject({
      name: "Already begun",
      availability: null,
      offers: [{ availability: "saleEnded" }],
    });
  });

  it("goes by the clock of the database, not that of the backend", async () => {
    const id = await concert("Clock check");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2099-01-01") });
    try {
      expect(await names("clock check")).toEqual(["Clock check"]);
      expect((await one(id))?.offers[0]?.availability).toBe("inStock");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("whether a concert has started", () => {
  it.each([
    ["is still to come", 1, "scheduled", false],
    ["began a quarter of an hour ago", -0.01, "scheduled", true],
    ["was cancelled and its date has passed", -1, "cancelled", true],
    ["is postponed and its old date has passed", -1, "postponed", false],
  ] as const)(
    "is answered for one that %s",
    async (when, days, status, hasStarted) => {
      const id = await concert(`Started ${when}`, {
        start: inDays(days),
        status,
      });
      expect((await one(id))?.hasStarted).toBe(hasStarted);
    },
  );
});

describe("a concert that isn't published", () => {
  it.each([
    ["has no publication date", null],
    ["is published later", new Date("2999-01-01")],
  ])(
    "can't be seen in the list, the search or at its address when it %s",
    async (when, published) => {
      const id = await concert(`Secret ${when}`, { published });
      expect(await names(`secret ${when}`)).toEqual([]);
      const all = await list({ first: 50 });
      expect(all.musicEvents.map((event) => event.id)).not.toContain(id);
      expect(await ask("one", { id })).toEqual({ data: { musicEvent: null } });
    },
  );

  it("looks the same as an address that is wrong", async () => {
    for (const id of ["nonsense", "con_01890000000070008000000000000000"])
      expect(await ask("one", { id })).toEqual({ data: { musicEvent: null } });
  });
});

describe("the search", () => {
  beforeAll(async () => {
    const [venue] = (await addPlaces(db, [
      {
        name: "Salle Écho",
        streetAddress: "Street 2",
        addressLocality: "Genève",
        addressCountry: "CH",
        timeZone: "Europe/Zurich",
        maximumAttendeeCapacity: 1000,
      },
    ])) as [string];
    await concert("Velvet Harbour", {
      venue,
      performers: ["Zoë Quill", "Second Act"],
    });
  });

  it.each([
    "velvet",
    "quill",
    "second",
    "echo",
    "geneve",
    "GENÈVE",
    "  zoe   velvet salle geneve ",
    // Accents typed as separate marks, as some keyboards and copied text do.
    "Zoe\u0308 velvet",
  ])("finds a concert by %j", async (search) => {
    expect(await names(search)).toEqual(["Velvet Harbour"]);
  });

  it("needs every word to appear somewhere", async () => {
    expect(await names("velvet nowhere")).toEqual([]);
  });

  it.each(["%", "_", "'", '"', "\\", '\'; drop table "Offer"; --'])(
    "reads %j as ordinary text",
    async (search) => {
      expect(await list({ search })).toEqual({
        musicEvents: [],
        nextCursor: null,
      });
    },
  );

  it("takes 100 characters and refuses 101", async () => {
    expect((await ask("list", { search: "a".repeat(100) })).errors).toBe(
      undefined,
    );
    const answer = await ask("list", { search: "a".repeat(101) });
    expect(answer.errors?.[0]?.extensions.code).toBe("invalidInput");
  });
});

const cursor = (text: string) => Buffer.from(text).toString("base64url");

describe("the pages", () => {
  it("neither skips nor repeats concerts that start at the same moment", async () => {
    const start = inDays(60);
    const ids = [];
    for (let index = 0; index < 3; index++)
      ids.push(await concert(`Twin ${index}`, { start }));
    const seen: string[] = [];
    let after: string | null = null;
    do {
      const page = await list({ search: "twin", first: 1, after });
      seen.push(...page.musicEvents.map((event) => event.id));
      after = page.nextCursor;
    } while (after && seen.length < 10);
    expect(seen.toSorted()).toEqual(ids.toSorted());
  });

  it("holds 20 concerts unless asked otherwise, and at most 50", async () => {
    for (let index = 0; index < 51; index++) await concert(`Crowd ${index}`);
    expect((await list({ search: "crowd" })).musicEvents).toHaveLength(20);
    const most = await list({ search: "crowd", first: 50 });
    expect(most.musicEvents).toHaveLength(50);
    expect(most.nextCursor).not.toBeNull();
  });

  it.each([0, -1, 51])("refuses to give %i concerts at once", async (first) => {
    const answer = await ask("list", { first });
    expect(answer.errors?.[0]?.extensions.code).toBe("invalidInput");
  });

  it.each([
    ["is empty", ""],
    ["is nonsense", "nonsense"],
    [
      "has a year 0",
      cursor("0000-01-01T00:00:00.000Z 01890000-0000-7000-8000-000000000000"),
    ],
    [
      "has a year beyond the database",
      cursor(
        "+275000-01-01T00:00:00.000Z 01890000-0000-7000-8000-000000000000",
      ),
    ],
  ])("calls a cursor invalid input when it %s", async (_, after) => {
    const answer = await ask("list", { after });
    expect(answer.errors?.[0]?.extensions.code).toBe("invalidInput");
  });
});

describe("one concert", () => {
  it("names the organiser, and the main act first", async () => {
    const id = await concert("Line-up", {
      performers: ["Main", "Support", "Opener"],
    });
    expect(await one(id)).toMatchObject({
      organizer: { name: "Night Owls" },
      performer: [{ name: "Main" }, { name: "Support" }, { name: "Opener" }],
    });
  });
});

describe("the database", () => {
  it("is asked as often for 20 concerts as for 1", async () => {
    for (let index = 0; index < 20; index++) await concert(`Query ${index}`);
    const spy = vi.spyOn(pg.Client.prototype, "query");
    try {
      await list({ search: "query", first: 1 });
      const forOne = spy.mock.calls.length;
      spy.mockClear();
      const page = await list({ search: "query", first: 20 });
      expect(page.musicEvents).toHaveLength(20);
      expect(forOne).toBeGreaterThan(0);
      expect(spy.mock.calls.length).toBe(forOne);
    } finally {
      spy.mockRestore();
    }
  });

  it.each([-1, 11])("refuses a counter of %i out of 10", async (available) => {
    const musicEventId = readId(
      "MusicEvent",
      await concert(`Counter ${available}`),
    ) as string;
    const pool = { musicEventId, name: "Box", capacity: 10 };
    await expect(addStockPools(db, [{ ...pool, available }])).rejects.toThrow();
    const [stockPoolId] = (await addStockPools(db, [
      { ...pool, available: 10 },
    ])) as [string];
    const [offerId] = (await addOffers(db, [
      {
        musicEventId,
        name: "Box",
        priceInCents: 0,
        priceCurrency: "CHF",
        validFrom: inDays(-1),
        offerStatus: "active",
      },
    ])) as [string];
    await expect(
      addStock(db, [
        { offerId, musicEventId, stockPoolId, capacity: 10, available },
      ]),
    ).rejects.toThrow();
  });

  it("refuses a negative price", async () => {
    await expect(
      concert("Negative", { tickets: [{ cents: -1 }] }),
    ).rejects.toThrow();
  });

  it("refuses an end before the start", async () => {
    await expect(
      addMusicEvents(db, [
        {
          name: "Backwards",
          organizerId,
          placeId,
          startDate: inDays(2),
          endDate: inDays(1),
          eventStatus: "scheduled",
        },
      ]),
    ).rejects.toThrow();
  });
});

describe("a postponed concert", () => {
  it("stays listed when its old date has passed, with its sale paused", async () => {
    await concert("Waiting for a date", {
      start: inDays(-3),
      status: "postponed",
    });
    const [found] = (await list({ search: "waiting for a date" })).musicEvents;
    expect(found).toMatchObject({
      eventStatus: "postponed",
      availability: "inStock",
    });
    expect(found?.offers.map((offer) => offer.availability)).toEqual([
      "salePaused",
    ]);
  });
});

describe("the lowest price", () => {
  it.each<[string, Ticket[], string | null]>([
    [
      "leaves out what is sold out, paused or not on sale yet",
      [
        { name: "a", cents: 1000, left: 0 },
        { name: "b", cents: 1500, status: "paused" },
        { name: "c", cents: 2000, from: 1 },
        { name: "d", cents: 2500 },
        { name: "e", cents: 3000 },
      ],
      "25.00",
    ],
    [
      "counts every type whose sale hasn't ended, when none can be bought",
      [
        { name: "a", cents: 1000, through: -1, from: -2 },
        { name: "b", cents: 1500, left: 0 },
        { name: "c", cents: 2000, status: "paused" },
      ],
      "15.00",
    ],
    [
      "is nothing when every sale has ended",
      [{ name: "a", cents: 1000, through: -1, from: -2 }],
      null,
    ],
  ])("%s", async (name, tickets, expected) => {
    await concert(name, { tickets });
    const [found] = (await list({ search: name })).musicEvents;
    expect(found?.lowPrice).toBe(expected);
  });
});
