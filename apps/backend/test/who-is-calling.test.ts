import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDatabase, type Db } from "../src/database.ts";
import { findSessionUser as findUserOfSession } from "../src/modules/identity/index.ts";
import { createServer } from "../src/server.ts";
import { fakeOutside } from "./fake-outside.ts";
import { freshDatabase } from "./fresh-database.ts";

const knownQueries = {
  start: "mutation { startGuestSession { token expires } }",
  parts: "{ systemParts { name } }",
};
const works = async () => {};

const findSessionUser = async (from: Db, token: string) =>
  (await findUserOfSession(from, token))?.id ?? null;

let db: Db;
let sql: pg.Client;
let url: string;
let close: () => Promise<void>;

beforeAll(async () => {
  const fresh = await freshDatabase();
  const database = connectDatabase(fresh.url);
  db = database.db;
  sql = new pg.Client({ connectionString: fresh.url });
  await sql.connect();
  const app = await createServer({
    ...fakeOutside(),
    appKey: "right-key",
    db,
    checks: {
      database: works,
      worker: works,
      paymentSimulator: works,
      emailSimulator: works,
    },
    knownQueries,
  });
  const server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = async () => {
    server.close();
    await sql.end();
    await database.close();
    await fresh.drop();
  };
});

afterAll(() => close());

const post = (body: string, headers: Record<string, string>) =>
  fetch(`${url}/graphql`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });

async function start(token?: string) {
  const response = await post('{"id":"start"}', {
    "x-app-key": "right-key",
    ...(token && { authorization: `Bearer ${token}` }),
  });
  const answer = (await response.json()) as {
    data: { startGuestSession: { token: string; expires: string } };
  };
  return { ...answer.data.startGuestSession, headers: response.headers };
}

const count = async (table: "User" | "Session") =>
  Number((await sql.query(`select count(*) from "${table}"`)).rows[0].count);

const daysUntil = (moment: string) =>
  (new Date(moment).getTime() - Date.now()) / 86_400_000;

describe("the app key", () => {
  it.each([
    ["no key", {}],
    ["a wrong key", { "x-app-key": "wrong-key" }],
    ["an empty key", { "x-app-key": "" }],
    ["the key as a session token", { authorization: "Bearer right-key" }],
  ])("refuses every request with %s", async (_what, headers) => {
    for (const body of ['{"id":"start"}', '{"id":"parts"}', "{broken"]) {
      const response = await post(body, headers);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({
        errors: [{ extensions: { code: "unauthenticated" } }],
      });
    }
    expect(await count("User")).toBe(0);
  });

  it("is needed for a GET too, and only counts in its own header", async () => {
    for (const search of ["?id=parts", "?id=parts&x-app-key=right-key"]) {
      expect((await fetch(`${url}/graphql${search}`)).status).toBe(401);
    }
  });

  it("can't be replaced by the token of a real session", async () => {
    const { token } = await start();
    await sql.query(`update "Session" set expires = now() + interval '1 hour'`);
    const response = await post('{"id":"start"}', {
      authorization: `Bearer ${token}`,
    });
    expect(response.status).toBe(401);
    const { rows } = await sql.query(
      `select 1 from "Session" where expires > now() + interval '2 hours'`,
    );
    expect(rows).toEqual([]);
  });

  it("isn't needed to ask whether the backend works", async () => {
    expect((await fetch(`${url}/health`)).status).toBe(200);
  });
});

describe("a guest session", () => {
  it("starts with a new guest, for 7 days, and is never cached", async () => {
    const started = await start();
    expect(daysUntil(started.expires)).toBeCloseTo(7, 2);
    expect(started.headers.get("cache-control")).toBe("no-store");
    expect(await findSessionUser(db, started.token)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("gives every guest their own user and token", async () => {
    const [one, two] = await Promise.all([start(), start()]);
    expect(one.token).not.toBe(two.token);
    expect(await findSessionUser(db, one.token)).not.toBe(
      await findSessionUser(db, two.token),
    );
  });

  it("goes on for 7 days again, with the same guest", async () => {
    const { token } = await start();
    await sql.query(`update "Session" set expires = now() + interval '1 hour'`);
    const users = await count("User");
    const continued = await start(token);
    expect(continued.token).toBe(token);
    expect(daysUntil(continued.expires)).toBeCloseTo(7, 2);
    expect(await count("User")).toBe(users);
  });

  it("is over after its last moment, and then a new guest starts", async () => {
    const { token } = await start();
    await sql.query(
      `update "Session" set expires = now() - interval '1 second'`,
    );
    expect(await findSessionUser(db, token)).toBeNull();
    expect((await start(token)).token).not.toBe(token);
  });

  it("never takes over a token that we didn't make", async () => {
    expect(await findSessionUser(db, "made-up")).toBeNull();
    expect((await start("made-up")).token).not.toBe("made-up");
  });

  it("keeps the token out of the database and the logs", async () => {
    const log = vi.spyOn(console, "log");
    const { token } = await start();
    await start(token);
    const { rows } = await sql.query(`select * from "Session"`);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
  });

  it("doesn't start by looking around", async () => {
    const before = [await count("User"), await count("Session")];
    for (const token of [undefined, "made-up"]) {
      const response = await post('{"id":"parts"}', {
        "x-app-key": "right-key",
        ...(token && { authorization: `Bearer ${token}` }),
      });
      expect(response.status).toBe(200);
    }
    expect([await count("User"), await count("Session")]).toEqual(before);
  });

  it("doesn't start with a GET, which a cache could keep", async () => {
    const before = await count("User");
    const response = await fetch(`${url}/graphql?id=start`, {
      headers: { "x-app-key": "right-key" },
    });
    expect(await response.text()).not.toContain('"token"');
    expect(await count("User")).toBe(before);
  });

  it("gives only its own guest more time", async () => {
    const [one, two] = await Promise.all([start(), start()]);
    await sql.query(`update "Session" set expires = now() + interval '1 hour'`);
    await start(one.token);
    await sql.query(
      `update "Session" set expires = expires - interval '2 hours'`,
    );
    expect(await findSessionUser(db, one.token)).not.toBeNull();
    expect(await findSessionUser(db, two.token)).toBeNull();
  });

  it("stays one session when it goes on many times at once", async () => {
    const { token } = await start();
    const before = [await count("User"), await count("Session")];
    const all = await Promise.all(
      Array.from({ length: 20 }, () => start(token)),
    );
    expect(new Set(all.map((one) => one.token))).toEqual(new Set([token]));
    expect([await count("User"), await count("Session")]).toEqual(before);
  });

  it("stays over, also after a new guest started in its place", async () => {
    const { token } = await start();
    const oldGuest = await findSessionUser(db, token);
    await sql.query(
      `update "Session" set expires = now() - interval '1 second'`,
    );
    const next = await start(token);
    expect(await findSessionUser(db, next.token)).not.toBe(oldGuest);
    expect(await findSessionUser(db, token)).toBeNull();
  });

  it("can't be used with the hash that the database keeps", async () => {
    const { token } = await start();
    const { rows } = await sql.query(`select "tokenHash" from "Session"`);
    for (const { tokenHash } of rows) {
      expect(await findSessionUser(db, tokenHash)).toBeNull();
    }
    expect(await findSessionUser(db, token)).not.toBeNull();
  });

  it("leaves no half guest and no secret behind when the database fails", async () => {
    const { token } = await start();
    const before = await count("User");
    const log = vi.spyOn(console, "log");
    log.mockClear();
    await sql.query(
      `alter table "Session" add constraint broken check (false) not valid`,
    );
    try {
      for (const sent of [undefined, token]) {
        const response = await post('{"id":"start"}', {
          "x-app-key": "right-key",
          ...(sent && { authorization: `Bearer ${sent}` }),
        });
        const answer = await response.text();
        expect(JSON.parse(answer)).toMatchObject({
          errors: [{ extensions: { code: "internal" } }],
        });
        expect(answer).not.toContain(token);
      }
    } finally {
      await sql.query(`alter table "Session" drop constraint broken`);
    }
    const { rows } = await sql.query(`select "tokenHash" from "Session"`);
    const logged = JSON.stringify(log.mock.calls);
    expect(log).toHaveBeenCalled();
    for (const secret of [token, ...rows.map((row) => row.tokenHash)]) {
      expect(logged).not.toContain(secret);
    }
    expect(await count("User")).toBe(before);
  });
});
