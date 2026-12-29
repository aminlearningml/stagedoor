import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectDatabase } from "../src/database.ts";
import { loadDemoData } from "../src/demo/load.ts";
import { databaseNow } from "../src/modules/catalog/index.ts";
import { createServer } from "../src/server.ts";
import { fakeOutside } from "./fake-outside.ts";
import { freshDatabase } from "./fresh-database.ts";

const knownQueries = {
  list: "query($search: String, $after: String) { musicEvents(search: $search, after: $after) { musicEvents { id name startDate } nextCursor } }",
  all: "query($after: String) { musicEvents(first: 50, after: $after) { musicEvents { name eventStatus startDate endDate availability location { timeZone } offers { validFrom availability priceCurrency } } nextCursor } }",
  one: "query($id: ID!) { musicEvent(id: $id) { name location { name timeZone } performer { name } offers { name price availability } availability lowPrice } }",
};

interface Page {
  musicEvents: { id: string; name: string; startDate: string }[];
  nextCursor: string | null;
}

let close: () => Promise<void>;
let url: string;
let databaseUrl: string;

beforeAll(async () => {
  const fresh = await freshDatabase();
  databaseUrl = fresh.url;
  const database = connectDatabase(fresh.url);
  await loadDemoData(database.db, await databaseNow(database.db));
  const app = await createServer({
    ...fakeOutside(),
    appKey: "test-app-key",
    db: database.db,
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

async function ask<T>(id: keyof typeof knownQueries, variables = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-app-key": "test-app-key",
    },
    body: JSON.stringify({ id, variables }),
  });
  return ((await response.json()) as { data: T }).data;
}

const list = async (variables = {}) =>
  (await ask<{ musicEvents: Page }>("list", variables)).musicEvents;

describe("the demo concerts", () => {
  it("are loaded only once", async () => {
    const again = connectDatabase(databaseUrl);
    expect(await loadDemoData(again.db, new Date())).toBe(0);
    await again.close();
  });

  it("lists the published ones soonest first, over several pages", async () => {
    const all = [];
    let after: string | null = null;
    do {
      const page: Page = await list({ after });
      all.push(...page.musicEvents);
      after = page.nextCursor;
    } while (after);

    expect(all).toHaveLength(59);
    expect(new Set(all.map((one) => one.id)).size).toBe(59);
    expect(all.map((one) => one.startDate)).toEqual(
      all.map((one) => one.startDate).toSorted(),
    );
  });

  it("finds a concert without its accents or capitals", async () => {
    const found = await list({ search: "neon PARADISO" });
    expect(found.musicEvents.map((one) => one.name)).toEqual(["Néon Sauvage"]);
  });

  it("shows one concert with its ticket types and labels", async () => {
    const [first] = (await list({ search: "juniper" })).musicEvents;
    const { musicEvent } = await ask<{ musicEvent: unknown }>("one", {
      id: first?.id,
    });
    expect(musicEvent).toMatchObject({
      location: { name: "AFAS Live", timeZone: "Europe/Amsterdam" },
      performer: [{ name: "Juniper & the Tides" }],
      // The price and our fee: 4% and 0.99.
      lowPrice: "47.79",
      availability: "inStock",
      offers: [
        { name: "Early bird standing", availability: "saleEnded" },
        { name: "Standing", price: "47.79", availability: "inStock" },
        { name: "Balcony seat", availability: "inStock" },
      ],
    });
  });

  it("holds the situations from real life that the pages must show", async () => {
    interface Shown {
      name: string;
      eventStatus: string;
      startDate: string;
      endDate: string | null;
      availability: string | null;
      location: { timeZone: string };
      offers: { availability: string; priceCurrency: string }[];
    }
    const all: Shown[] = [];
    let after: string | null = null;
    do {
      const page: { musicEvents: Shown[]; nextCursor: string | null } = (
        await ask<{ musicEvents: typeof page }>("all", { after })
      ).musicEvents;
      all.push(...page.musicEvents);
      after = page.nextCursor;
    } while (after);
    const offers = all.flatMap((one) => one.offers);
    const inAYear = new Date();
    inAYear.setFullYear(inAYear.getFullYear() + 1);
    const day = (one: Shown, moment: string) =>
      new Date(moment).toLocaleDateString("en-CA", {
        timeZone: one.location.timeZone,
      });

    expect(all.every((one) => new Date(one.startDate) < inAYear)).toBe(true);
    expect(new Set(all.map((one) => one.location.timeZone)).size).toBe(3);
    expect(new Set(offers.map((one) => one.priceCurrency)).size).toBe(3);
    expect(new Set(all.map((one) => one.eventStatus))).toEqual(
      new Set(["scheduled", "cancelled", "postponed", "rescheduled"]),
    );
    expect(new Set(offers.map((one) => one.availability))).toEqual(
      new Set([
        "saleEnded",
        "onSaleLater",
        "soldOut",
        "salePaused",
        "limitedAvailability",
        "inStock",
      ]),
    );
    expect(all.map((one) => one.availability)).toEqual(
      expect.arrayContaining(["soldOut", "limitedAvailability", "inStock"]),
    );
    expect(all.some((one) => one.endDate === null)).toBe(true);
    expect(
      all.some(
        (one) => one.endDate && day(one, one.endDate) > day(one, one.startDate),
      ),
    ).toBe(true);
    expect(new Set(all.map((one) => one.startDate)).size).toBeLessThan(
      all.length,
    );
    expect(all.some((one) => one.name.length > 100)).toBe(true);
  });
});
