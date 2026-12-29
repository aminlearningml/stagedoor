import { afterAll, beforeAll, expect, it } from "vitest";
import { loadDemoAccounts, loadDemoData } from "../src/demo/load.ts";
import { writeId } from "../src/ids.ts";
import { databaseNow } from "../src/modules/catalog/index.ts";
import { openBoxOffice, type OrganizerConcertAnswer } from "./box-office.ts";

interface Account {
  email: string;
  passphrase: string;
  name: string;
  roleName: string;
  organizer: { id: string; name: string };
}

let office: Awaited<ReturnType<typeof openBoxOffice>>;

beforeAll(async () => {
  office = await openBoxOffice();
});
afterAll(() => office.close());

const accounts = async () =>
  (await office.ask("demoAccounts", undefined)).data![
    "demoAccounts"
  ] as Account[];

it("are added when they are missing, once, and each one works", async () => {
  expect(await accounts()).toEqual([]);
  // Without their organiser there is nowhere to work.
  expect(await loadDemoAccounts(office.db)).toBe(0);

  await office.sql.query(`delete from "Organization"`);
  await loadDemoData(office.db, await databaseNow(office.db));
  expect(await loadDemoAccounts(office.db)).toBe(2);
  expect(await loadDemoAccounts(office.db)).toBe(0);

  const all = await accounts();
  expect(all).toMatchObject([
    { name: "Femke de Wit", roleName: "owner", email: "owner@example.com" },
    {
      name: "Joris Bakker",
      roleName: "eventManager",
      email: "staff@example.com",
    },
  ]);
  for (const { email, passphrase, organizer } of all) {
    expect(organizer.name).toBe("Lantaarn Live");
    const { data } = await office.ask("signIn", undefined, {
      input: { email, passphrase },
    });
    const { token } = data!["signIn"] as { token: string };
    const lists = await Promise.all(
      ["draft", "upcoming", "past"].map((list) =>
        office.ask("organizerList", token, {
          organizerId: organizer.id,
          list,
          first: 50,
        }),
      ),
    );
    for (const { data: listed } of lists) {
      const { musicEvents } = listed!["organizerMusicEvents"] as {
        musicEvents: { isExample: boolean }[];
      };
      expect(musicEvents.length).toBeGreaterThan(0);
      expect(musicEvents.every((one) => one.isExample)).toBe(true);
    }
  }
});

it("count every sold ticket of an example once", async () => {
  const { rows } = await office.sql.query(
    `select p.id from "StockPool" p join "Stock" s on s."stockPoolId" = p.id
     group by p.id having sum(s.capacity - s.available) <> p.capacity - p.available`,
  );
  expect(rows).toEqual([]);
});

it("show examples whose numbers add up", async () => {
  const [femke] = await accounts();
  const { data } = await office.ask("signIn", undefined, {
    input: { email: femke!.email, passphrase: femke!.passphrase },
  });
  const { token } = data!["signIn"] as { token: string };
  for (const list of ["draft", "upcoming", "past"]) {
    const { data: listed } = await office.ask("organizerList", token, {
      organizerId: femke!.organizer.id,
      list,
      first: 50,
    });
    const { musicEvents } = listed!["organizerMusicEvents"] as {
      musicEvents: OrganizerConcertAnswer[];
    };
    for (const { sales, offers } of musicEvents) {
      const total = (field: "sold" | "incomeInCents") =>
        offers.reduce((sum, one) => sum + one.sales[field]!, 0);
      expect(total("sold")).toBe(sales.sold);
      expect(total("incomeInCents")).toBe(sales.incomeInCents);
      for (const one of [sales, ...offers.map((offer) => offer.sales)]) {
        expect(one.held).toBe(0);
        expect(one.sold).toBeGreaterThanOrEqual(0);
        expect(one.sold).toBeLessThanOrEqual(one.capacity);
        expect(one.left).toBeLessThanOrEqual(sales.left);
      }
    }
  }
});

it("hide the concerts of the other organisers from both accounts", async () => {
  const { rows } = await office.sql.query<{ id: string; concert: string }>(
    `select o.id, min(m.id::text) as concert from "Organization" o
     join "MusicEvent" m on m."organizerId" = o.id
     where o.name <> 'Lantaarn Live' group by o.id`,
  );
  expect(rows).toHaveLength(3);
  for (const { email, passphrase } of await accounts()) {
    const { data } = await office.ask("signIn", undefined, {
      input: { email, passphrase },
    });
    const { token } = data!["signIn"] as { token: string };
    for (const { id, concert } of rows) {
      const { code } = await office.ask("organizerList", token, {
        organizerId: writeId("Organization", id),
        list: "upcoming",
      });
      expect(code).toBe("notFound");
      expect(
        await office.asOrganizer(token, writeId("MusicEvent", concert)),
      ).toBeNull();
    }
  }
});

it("have sold nothing yet for a draft", async () => {
  const { rows } = await office.sql.query(
    `select p.capacity - p.available as sold from "StockPool" p
     join "MusicEvent" e on e.id = p."musicEventId" where e."datePublished" is null`,
  );
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((row) => row.sold === 0)).toBe(true);
});
