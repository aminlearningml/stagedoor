import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectDatabase } from "../src/database.ts";
import { loadDemoData } from "../src/demo/load.ts";
import { databaseNow } from "../src/modules/catalog/index.ts";
import { createServer } from "../src/server.ts";
import { freshDatabase } from "./fresh-database.ts";

const knownQueries = {
  list: "query($search: String, $after: String) { musicEvents(search: $search, after: $after) { musicEvents { id name startDate } nextCursor } }",
  one: "query($id: ID!) { musicEvent(id: $id) { name location { name timeZone } performer { name } offers { name price availability } availability lowPrice } }",
};

interface Page {
  musicEvents: { id: string; name: string; startDate: string }[];
  nextCursor: string | null;
}

let close: () => Promise<void>;
let url: string;

beforeAll(async () => {
  const fresh = await freshDatabase();
  const database = connectDatabase(fresh.url);
  await loadDemoData(database.db, await databaseNow(database.db));
  const app = await createServer({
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
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, variables }),
  });
  return ((await response.json()) as { data: T }).data;
}

const list = async (variables = {}) =>
  (await ask<{ musicEvents: Page }>("list", variables)).musicEvents;

describe("the demo concerts", () => {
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
      lowPrice: "45.00",
      availability: "inStock",
      offers: [
        { name: "Early bird standing", availability: "saleEnded" },
        { name: "Standing", price: "45.00", availability: "inStock" },
        { name: "Balcony seat", availability: "inStock" },
      ],
    });
  });
});
