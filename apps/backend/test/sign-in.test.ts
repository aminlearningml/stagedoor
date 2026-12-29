import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { writeId } from "../src/ids.ts";
import {
  addOrganizations,
  addRegisteredUser,
} from "../src/modules/identity/index.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let owner: Awaited<ReturnType<typeof office.colleague>>;

beforeAll(async () => {
  office = await openBoxOffice();
  owner = await office.colleague("owner");
});
afterAll(() => office.close());

const signIn = (email: string, passphrase: string) =>
  office.ask("signIn", undefined, { input: { email, passphrase } });
const tokenOf = async (email: string, passphrase: string) =>
  ((await signIn(email, passphrase)).data!["signIn"] as { token: string })
    .token;
const currentUser = async (token?: string) =>
  (await office.ask("currentUser", token)).data?.["currentUser"];

/** The fastest of a few wrong passwords, so that a busy computer doesn't decide. */
async function fastest(email: string) {
  const times: number[] = [];
  for (let turn = 0; turn < 8; turn += 1) {
    const start = performance.now();
    await signIn(email, "wrong");
    times.push(performance.now() - start);
  }
  return Math.min(...times);
}

describe("signing in", () => {
  it("shows who you are, where you work and what you may do", async () => {
    expect(await currentUser(owner.token)).toEqual({
      id: `usr_${owner.id.replaceAll("-", "")}`,
      name: "Person 1",
      email: owner.email,
      organizationRole: [
        {
          organizer: { id: expect.stringMatching(/^org_/), name: "Night Owls" },
          roleName: "owner",
          permissions: [
            "DiscountCode.edit",
            "MusicEvent.cancel",
            "MusicEvent.edit",
            "MusicEvent.move",
            "MusicEvent.publish",
            "MusicEvent.view",
            "MusicEvent.viewIncome",
            "Offer.pause",
            "OrganizationRole.edit",
            "PayoutAccount.edit",
            "Payout.view",
            "RefundRequest.decide",
            "TicketInvitation.edit",
          ],
        },
      ],
    });
  });

  it("gives an event manager fewer permissions", async () => {
    const staff = await office.colleague("eventManager");
    expect(await currentUser(staff.token)).toMatchObject({
      organizationRole: [
        {
          roleName: "eventManager",
          permissions: [
            "DiscountCode.edit",
            "MusicEvent.edit",
            "MusicEvent.publish",
            "MusicEvent.view",
            "Offer.pause",
            "TicketInvitation.edit",
          ],
        },
      ],
    });
  });

  it("starts a session of 12 hours, also with the address in capitals", async () => {
    const { data } = await signIn(owner.email.toUpperCase(), owner.passphrase);
    const { expires } = data!["signIn"] as { expires: string };
    const hours = (new Date(expires).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeCloseTo(12, 1);
  });

  it("gives the same answer for every mistake", async () => {
    const guest = await office.guest();
    const concert = await office.concert([5]);
    const { order } = await office.place(guest, concert, [1]);
    await office.pay(guest, order!.id, "succeed", "guest-only@example.com");
    for (const [email, passphrase] of [
      [owner.email, "wrong"],
      [owner.email, ""],
      [owner.email, "a".repeat(129)],
      [owner.email, `${owner.passphrase}\0`],
      ["nobody@example.com", owner.passphrase],
      ["guest-only@example.com", owner.passphrase],
      [`${owner.email}\0`, owner.passphrase],
      ["", owner.passphrase],
    ] as const)
      expect((await signIn(email, passphrase)).code).toBe("signInFailed");
  });

  it("takes as long for an unknown address as for a wrong password", async () => {
    const known = await fastest(owner.email);
    const unknown = await fastest("nobody@example.com");
    expect(unknown).toBeGreaterThan(known / 2);
    expect(unknown).toBeLessThan(known * 2);
  });

  it("takes a password of 128 characters", async () => {
    const login = { email: "long@example.com", passphrase: "é".repeat(128) };
    await addRegisteredUser(office.db, {
      ...login,
      name: "Long",
      roleName: "eventManager",
      organizerId: office.organizerId,
    });
    expect(await tokenOf(login.email, login.passphrase)).toBeTruthy();
    expect((await signIn(login.email, "é".repeat(129))).code).toBe(
      "signInFailed",
    );
  });

  it("refuses a password that has ended", async () => {
    const { id, email, passphrase } = await office.colleague("eventManager");
    await office.sql.query(
      `update "Credential" set "dateEnded" = now() where "userId" = $1`,
      [id],
    );
    expect((await signIn(email, passphrase)).code).toBe("signInFailed");
  });

  it("lets other requests through while many sign in", async () => {
    let signedIn = 0;
    const crowd = Array.from({ length: 30 }, async () => {
      const { code } = await signIn(owner.email, "wrong");
      signedIn += code === "signInFailed" ? 1 : 0;
    });
    const { data } = await office.ask("publicList", undefined);
    const before = signedIn;
    await Promise.all(crowd);
    expect(data?.["musicEvents"]).toBeTruthy();
    expect(before).toBeLessThan(signedIn);
  });

  it("refuses some when many try at once, and works again after that", async () => {
    const all = await Promise.all(
      Array.from({ length: 60 }, () => signIn(owner.email, "wrong")),
    );
    const codes = new Set(all.map((one) => one.code));
    expect(codes).toEqual(new Set(["signInFailed", "tooManyAttempts"]));
    expect(await tokenOf(owner.email, owner.passphrase)).toBeTruthy();
  });

  it("keeps passwords, tokens and addresses out of the logs and the tables", async () => {
    const log = vi.spyOn(console, "log");
    const token = await tokenOf(owner.email, owner.passphrase);
    await signIn(owner.email, "a wrong password");
    await office.ask("signOut", token);
    const logged = JSON.stringify(log.mock.calls);
    for (const secret of [token, owner.email, owner.passphrase, "a wrong pass"])
      expect(logged).not.toContain(secret);
    const { rows } = await office.sql.query(
      `select "tokenHash" as kept from "Session" union all select "secretHash" from "Credential"`,
    );
    for (const secret of [token, owner.passphrase])
      expect(JSON.stringify(rows)).not.toContain(secret);
  });
});

it("keeps passwords, tokens and addresses out of the logs when the database fails", async () => {
  const { email, passphrase, token } = await office.colleague("owner");
  const log = vi.spyOn(console, "log");
  log.mockClear();
  const breaks = [
    [
      `alter table "Session" add constraint broken check (false) not valid`,
      `alter table "Session" drop constraint broken`,
    ],
    [
      `alter table "Credential" rename to "Elsewhere"`,
      `alter table "Elsewhere" rename to "Credential"`,
    ],
  ] as const;
  for (const [breakIt, repairIt] of breaks) {
    await office.sql.query(breakIt);
    try {
      expect((await signIn(email, passphrase)).code).toBe("internal");
      await office.ask("signOut", token);
    } finally {
      await office.sql.query(repairIt);
    }
  }
  const logged = JSON.stringify(log.mock.calls);
  expect(logged).toContain("request failed");
  for (const secret of [email, passphrase, token])
    expect(logged).not.toContain(secret);
});

it("shows no demo account when only a guest has its address", async () => {
  await office.sql.query(
    `insert into "User" (kind, email) values ('guest', 'owner@example.com')`,
  );
  const { data } = await office.ask("demoAccounts", undefined);
  expect(data).toEqual({ demoAccounts: [] });
});

describe("signing out", () => {
  it("ends only this session, at once", async () => {
    const one = await tokenOf(owner.email, owner.passphrase);
    const two = await tokenOf(owner.email, owner.passphrase);
    expect((await office.ask("signOut", one)).data).toEqual({ signOut: true });
    expect(await currentUser(one)).toBeNull();
    expect(await currentUser(two)).not.toBeNull();
  });

  it("is fine without a session, and leaves a guest their orders", async () => {
    const guest = await office.guest();
    for (const token of [undefined, "made-up", guest])
      expect((await office.ask("signOut", token)).data).toEqual({
        signOut: true,
      });
    expect((await office.ask("orders", guest)).orders).toEqual({
      orders: [],
      nextCursor: null,
    });
  });
});

describe("a session that was signed out", () => {
  it("opens nothing for someone who copied it, and can't go on", async () => {
    const { token } = await office.colleague("owner");
    const { id } = await office.concert([5]);
    await office.ask("signOut", token);
    for (const answer of [
      await office.ask("organizerOne", token, { id }),
      await office.ask("organizerList", token, {
        organizerId: writeId("Organization", office.organizerId),
        list: "upcoming",
      }),
      await office.ask("orders", token),
      await office.ask("messages", token),
    ])
      expect(answer.code).toBe("unauthenticated");
    const { data } = await office.ask("start", token);
    expect(data!["startGuestSession"]).not.toMatchObject({ token });
    expect(await currentUser(token)).toBeNull();
    expect((await office.ask("signOut", token)).data).toEqual({
      signOut: true,
    });
  });
});

describe("the answers about someone's account", () => {
  it("are never cached", async () => {
    const { id } = await office.concert([5]);
    const input = { email: owner.email, passphrase: owner.passphrase };
    for (const [query, variables] of [
      ["signIn", { input }],
      ["currentUser", {}],
      ["organizerOne", { id }],
      [
        "organizerList",
        {
          organizerId: writeId("Organization", office.organizerId),
          list: "upcoming",
        },
      ],
    ] as const) {
      const response = await fetch(office.api, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-app-key": "test-app-key",
          authorization: `Bearer ${owner.token}`,
        },
        body: JSON.stringify({ id: query, variables }),
      });
      expect(await response.json()).not.toHaveProperty("errors");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });
});

describe("a dashboard session", () => {
  it("ends after its time", async () => {
    const { token } = await office.colleague("owner");
    await office.sql.query(
      `update "Session" set expires = now() - interval '1 second' where "userId" = (select max(id::text)::uuid from "User")`,
    );
    expect(await currentUser(token)).toBeNull();
  });

  it("can't reach orders or the inbox", async () => {
    const id = "ord_0198c2f07b3e7cc398a5b0d1f2a3c4d5";
    const concert = await office.concert([5]);
    const answers = await Promise.all([
      office.place(owner.token, concert, [1]),
      office.cancel(owner.token, id),
      office.pay(owner.token, id),
      office.resend(owner.token, id, "guest@example.com"),
      office.ask("order", owner.token, { id }),
      office.ask("open", owner.token, { musicEventId: concert.id }),
      office.ask("orders", owner.token),
      office.ask("messages", owner.token),
      office.ask("message", owner.token, { id }),
    ]);
    expect(answers.map((one) => one.code)).toEqual(
      answers.map(() => "forbidden"),
    );
  });

  it("is never made longer or taken over by a guest session", async () => {
    const before = await office.sql.query(
      `select id, expires from "Session" order by id`,
    );
    const { data } = await office.ask("start", owner.token);
    const { token } = data!["startGuestSession"] as { token: string };
    expect(token).not.toBe(owner.token);
    expect(await currentUser(token)).toBeNull();
    const after = await office.sql.query(
      `select id, expires from "Session" order by id limit ${before.rows.length}`,
    );
    expect(after.rows).toEqual(before.rows);
  });
});

const refuses = (statement: string, values: unknown[] = []) =>
  expect(office.sql.query(statement, values)).rejects.toThrow();

const addUser = (kind: string) =>
  `insert into "User" (kind, name, email) values ('${kind}', 'Someone', upper($1))`;

describe("the tables", () => {
  it("refuse a second registered user with an address, but not a guest", async () => {
    await refuses(addUser("registered"), [owner.email]);
    await office.sql.query(addUser("guest"), [owner.email]);
    expect(await tokenOf(owner.email, owner.passphrase)).toBeTruthy();
  });

  it("refuse a registered user without a name or an address", async () => {
    await refuses(`insert into "User" (kind, name) values ('registered', 'A')`);
    await refuses(
      `insert into "User" (kind, email) values ('registered', 'a@example.com')`,
    );
  });

  it("refuse a second password or the same role, unless the first ended", async () => {
    const addCredential = `insert into "Credential" ("userId", kind, "secretHash") values ($1, 'password', 'x')`;
    const again = `insert into "OrganizationRole" ("userId", "organizationId", "roleId", kind)
      select "userId", "organizationId", "roleId", kind from "OrganizationRole" where "userId" = $1 limit 1`;
    const { id } = await office.colleague("eventManager");
    for (const [table, statement] of [
      ["Credential", addCredential],
      ["OrganizationRole", again],
    ] as const) {
      await refuses(statement, [id]);
      await office.sql.query(
        `update "${table}" set "dateEnded" = now() where "userId" = $1`,
        [id],
      );
      await office.sql.query(statement, [id]);
    }
  });

  it("refuse a role of an organiser at the platform", async () => {
    const [platform] = await addOrganizations(office.db, [
      { name: "Stagedoor", kind: "platform" },
    ]);
    for (const kind of ["platform", "organizer"])
      await refuses(
        `insert into "OrganizationRole" ("userId", "organizationId", "roleId", kind)
         select $1, $2, id, '${kind}' from "Role" where name = 'owner'`,
        [owner.id, platform],
      );
  });

  it("refuse a concert that disappears without someone who made it", async () => {
    const { uuid } = await office.concert([5]);
    await refuses(`update "MusicEvent" set expires = now() where id = $1`, [
      uuid,
    ]);
  });

  it("refuse a role of the platform at an organiser, and two with one name", async () => {
    await refuses(
      `insert into "Role" (name, kind) values ('owner', 'platform')`,
    );
    await refuses(`insert into "Permission" (name) values ('MusicEvent.view')`);
    for (const kind of ["platform", "organizer"])
      await refuses(
        `insert into "OrganizationRole" ("userId", "organizationId", "roleId", kind)
         select $1, $2, id, '${kind}' from "Role" where name = 'support'`,
        [owner.id, office.organizerId],
      );
  });
});
