import { afterAll, beforeAll, expect, it } from "vitest";
import { loadDemoAccounts, loadDemoData } from "../src/demo/load.ts";
import { databaseNow } from "../src/modules/catalog/index.ts";
import { openBoxOffice } from "./box-office.ts";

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
    { name: "Joris Bakker", roleName: "staff", email: "staff@example.com" },
  ]);
  for (const { email, passphrase, organizer } of all) {
    expect(organizer.name).toBe("Lantaarn Live");
    const { data } = await office.ask("signIn", undefined, {
      input: { email, passphrase },
    });
    const { token } = data!["signIn"] as { token: string };
    const lists = await Promise.all(
      ["draft", "upcoming"].map((list) =>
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
