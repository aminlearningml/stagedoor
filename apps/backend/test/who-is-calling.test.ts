import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectDatabase, type Db } from "../src/database.ts";
import { findSessionUser } from "../src/modules/identity/index.ts";
import { createServer } from "../src/server.ts";
import { freshDatabase } from "./fresh-database.ts";

const knownQueries = {
  start: "mutation { startGuestSession { token expires } }",
  parts: "{ systemParts { name } }",
};
const works = async () => {};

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
    await sql.query(`update "Session" set expires = now()`);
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
});
