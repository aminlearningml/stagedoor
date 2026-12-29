import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { platformAccounts, platformName } from "../src/demo/accounts.ts";
import { readId, writeId } from "../src/ids.ts";
import {
  addRegisteredUser,
  findPlatform,
} from "../src/modules/identity/index.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let support: string;
let admin: string;

beforeAll(async () => {
  office = await openBoxOffice();
  const organizerId = await findPlatform(office.db, platformName);
  for (const { organizer: _, ...login } of platformAccounts)
    await addRegisteredUser(office.db, {
      ...login,
      organizerId,
      isShared: true,
    });
  [support, admin] = (await Promise.all(
    platformAccounts.map((one) => signIn(one.email, one.passphrase)),
  )) as [string, string];
});
afterAll(() => office.close());

const longWords = "a long and quiet passphrase";
let people = 0;
const newAddress = () => `person-${(people += 1)}@example.com`;

const tokenIn = (data: unknown, field: string) =>
  (data as Record<string, { token: string } | undefined> | null)?.[field]
    ?.token;

async function signIn(email: string, passphrase: string, guest?: string) {
  const { data, code } = await office.ask("signIn", guest, {
    input: { email, passphrase },
  });
  return tokenIn(data, "signIn") ?? code!;
}

const signUp = (
  guest: string | undefined,
  input: Partial<{
    name: string;
    email: string;
    passphrase: string;
    addsGuestOrders: boolean;
  }> = {},
) =>
  office.ask("signUp", guest, {
    input: {
      name: "Ana Jansen",
      email: newAddress(),
      passphrase: longWords,
      addsGuestOrders: true,
      ...input,
    },
  });

/** A new account, with the guest session that signed up. */
async function account(addsGuestOrders = true, guestToken?: string) {
  const guest = guestToken ?? (await office.guest());
  const email = newAddress();
  const { data } = await signUp(guest, { email, addsGuestOrders });
  return { guest, email, token: tokenIn(data, "signUp")! };
}

const ordersOf = async (token: string) =>
  (await office.ask("orders", token)).orders!.orders.map((one) => one.id);

async function hold(token: string) {
  const concert = await office.concert([10]);
  const { order } = await office.place(token, concert, [1]);
  return order!.id;
}

/** Pays as a guest, or with an account when the address is left out. */
const pay = (token: string, orderId: string, email?: string) =>
  office.ask("pay", token, {
    input: { orderId, outcome: "succeed", email },
  });

const resetCode = async (guest: string) => {
  await office.sendDue();
  const { data } = await office.ask("messages", guest);
  const [first] = data!["messages"] as { text: string }[];
  return /code=([\w-]+)/.exec(first?.text ?? "")?.[1];
};

const change = (token: string, currentPassphrase: string) =>
  office.ask("changePassphrase", token, {
    input: {
      currentPassphrase,
      newPassphrase: "another long passphrase",
    },
  });

const request = (email: string) =>
  office.ask("requestReset", undefined, { input: { email } });

const reset = (code: string, newPassphrase = "a brand new passphrase") =>
  office.ask("reset", undefined, { input: { code, newPassphrase } });

const input = async (name?: string) => {
  const { data } = await office.ask("choices", undefined);
  const artist = (data!["musicGroups"] as { id: string }[])[0]!.id;
  const start = new Date(Date.now() + 30 * 86_400_000);
  return {
    performerIds: [artist],
    placeId: writeId("Place", office.placeId),
    startDate: start.toISOString(),
    capacity: 100,
    offers: [
      {
        name: "Standing",
        priceInCents: 1500,
        capacity: 100,
        validFrom: new Date().toISOString(),
      },
    ],
    ...(name !== undefined && { name }),
  };
};

const start = (token: string, name = "Ana Live") =>
  office.ask("createOrganizer", token, { input: { name } });

const concertOf = (data: unknown) =>
  (data as { createMusicEvent: { id: string } }).createMusicEvent.id;

const publish = (token: string, musicEventId: string) =>
  office.ask("publish", token, { input: { musicEventId, version: 1 } });

async function organiser() {
  await office.sql.query(
    `insert into "MusicGroup" (name) select 'The Quiet Ones'
     where not exists (select 1 from "MusicGroup")`,
  );
  const own = await account();
  const { data } = await start(own.token);
  const { id } = data!["createOrganizer"] as { id: string };
  return { ...own, organizerId: id };
}

const create = async (token: string, organizerId: string, name?: string) =>
  office.ask("create", token, {
    input: { organizerId, musicEvent: await input(name) },
  });

const onTheSite = async (id: string) => {
  const link = await office.ask("publicOne", undefined, { id });
  const list = await office.ask("publicList", undefined);
  const search = await office.ask("publicSearch", undefined, {
    search: "Living",
  });
  const has = (answer: typeof list) =>
    (
      answer.data!["musicEvents"] as { musicEvents: { id: string }[] }
    ).musicEvents.some((one) => one.id === id);
  return [link.data!["musicEvent"] !== null, has(list), has(search)];
};

const platform = async (token: string | undefined, orderId: string) => {
  const email = "nobody@example.com";
  const answers = [
    await office.ask("platformUser", token, { email }),
    await office.ask("platformOrder", token, { id: orderId }),
    await office.ask("platformOrganizers", token),
  ];
  return answers.map((one) => one.code ?? "ok");
};

const block = (token: string, userId: string, reason = "Spam accounts") =>
  office.ask("blockUser", token, { input: { userId, reason } });

const idOf = async (email: string, token = support) => {
  const { data } = await office.ask("platformUser", token, { email });
  return (data!["platformUser"] as { id: string }).id;
};

describe("signing up", () => {
  it("takes the orders of the guest only after a yes", async () => {
    for (const addsGuestOrders of [true, false]) {
      const guest = await office.guest();
      const orderId = await hold(guest);
      const own = await account(addsGuestOrders, guest);
      expect(await ordersOf(own.token)).toEqual(
        addsGuestOrders ? [orderId] : [],
      );
      // The guest keeps the page of the order.
      expect(await ordersOf(guest)).toEqual([orderId]);
    }
  });

  it("refuses a taken address in capitals, also twice at once", async () => {
    const { email } = await account();
    const taken = await signUp(await office.guest(), {
      email: email.toUpperCase(),
    });
    expect(taken.code).toBe("emailTaken");
    const address = newAddress();
    const both = await Promise.all(
      [await office.guest(), await office.guest()].map((guest) =>
        signUp(guest, { email: address }),
      ),
    );
    expect(both.map((one) => one.code ?? "ok").toSorted()).toEqual([
      "emailTaken",
      "ok",
    ]);
  });

  it.each([
    ["name", { name: "Ana\nJansen" }],
    ["name", { name: "x".repeat(61) }],
    ["email", { email: "ana@gmail.com" }],
    ["passphrase", { passphrase: "fourteen chars" }],
    ["passphrase", { passphrase: "a".repeat(20) }],
    ["passphrase", { name: longWords }],
  ])("says that %s is wrong", async (field, wrong) => {
    const answer = await signUp(await office.guest(), wrong);
    expect([answer.code, answer.field]).toEqual(["invalidInput", field]);
  });

  it("takes 60 emoji as a name, and needs a guest", async () => {
    const answer = await signUp(await office.guest(), {
      name: "🎸".repeat(60),
    });
    expect(answer.code).toBeUndefined();
    expect((await signUp(undefined)).code).toBe("unauthenticated");
    expect((await signUp((await account()).token)).code).toBe("forbidden");
  });

  it("keeps the guest session for 90 days, also after a later hold", async () => {
    const { guest } = await account();
    await office.ask("start", guest);
    const { rows } = await office.sql.query<{ days: number }>(
      `select (extract(epoch from max(expires) - now()) / 86400)::float8 as days from "Session"`,
    );
    expect(rows[0]!.days).toBeCloseTo(90, 0);
  });
});

describe("an order of an account", () => {
  it("is for its guest and its account, and for nobody else", async () => {
    const guest = await office.guest();
    const orderId = await hold(guest);
    const own = await account(true, guest);
    const other = await account();
    const shared = await office.colleague("owner");
    const seen = async (token: string | undefined) => {
      const answer = await office.ask("order", token, { id: orderId });
      return answer.order?.id ?? answer.code ?? null;
    };
    expect(await seen(guest)).toBe(orderId);
    expect(await seen(own.token)).toBe(orderId);
    expect(await seen(await office.guest())).toBeNull();
    expect(await seen(other.token)).toBeNull();
    expect(await seen(shared.token)).toBe("forbidden");
    expect(await seen(undefined)).toBe("unauthenticated");
    expect((await office.cancel(other.token, orderId)).code).toBe("notFound");
    expect((await pay(other.token, orderId)).code).toBe("notFound");
    expect((await office.resend(other.token, orderId, "")).code).toBe(
      "invalidInput",
    );
    expect((await office.cancel(own.token, orderId)).code).toBeUndefined();
  });

  it("is paid with the address of the account", async () => {
    const own = await account();
    const orderId = await hold(own.token);
    const wrong = await pay(own.token, orderId, "other@example.com");
    expect([wrong.code, wrong.field]).toEqual(["invalidInput", "email"]);
    const paid = await pay(own.token, orderId);
    expect(paid.order?.confirmation?.toRecipient).toBe(own.email);
    await office.sendDue();
    const { data } = await office.ask("messages", own.token);
    expect(data!["messages"]).toHaveLength(1);
  });

  it("joins the account that the browser knows, only with its address", async () => {
    const own = await account();
    const elsewhere = await office.guest();
    for (const [guest, email, joins] of [
      [own.guest, own.email.toUpperCase(), true],
      [own.guest, "someone-else@example.com", false],
      [elsewhere, own.email, false],
    ] as const) {
      const orderId = await hold(guest);
      expect((await pay(guest, orderId, email)).code).toBeUndefined();
      expect((await ordersOf(own.token)).includes(orderId)).toBe(joins);
    }
    // Signing in makes the other browser know the account too.
    await signIn(own.email, longWords, elsewhere);
    const orderId = await hold(elsewhere);
    await pay(elsewhere, orderId, own.email);
    expect(await ordersOf(own.token)).toContain(orderId);
  });
});

describe("wrong passwords", () => {
  it("are at most 10 before the account waits, also when they come at once", async () => {
    const own = await account();
    await Promise.all(
      Array.from({ length: 100 }, () => signIn(own.email, "wrong")),
    );
    const checked = async () =>
      (
        await office.sql.query<{ count: number }>(
          `select "failedAttempts" as count from "Credential" c
           join "User" u on u.id = c."userId" where u.email = $1`,
          [own.email],
        )
      ).rows[0]!.count;
    expect(await checked()).toBeLessThanOrEqual(10);
    while ((await checked()) < 10) await signIn(own.email, "wrong");
    expect(await signIn(own.email, longWords)).toBe("signInBlocked");
    // The session that is open keeps working.
    expect((await office.ask("orders", own.token)).code).toBeUndefined();
    await office.sql.query(
      `update "Credential" set "blockedUntil" = now() - interval '1 second',
       "dateLastFailed" = now() - interval '16 minutes'`,
    );
    expect(await signIn(own.email, "wrong")).toBe("signInFailed");
    expect(await checked()).toBe(1);
    expect(await signIn(own.email, longWords)).not.toBe("signInBlocked");
    expect(await checked()).toBe(0);
  });

  it("never make a demo account wait", async () => {
    const shared = await office.colleague("owner");
    for (let turn = 0; turn < 12; turn += 1) await signIn(shared.email, "no");
    expect(await signIn(shared.email, shared.passphrase)).not.toContain(
      "signIn",
    );
  });
});

describe("a password", () => {
  it("is changed by its account, which ends the other sessions", async () => {
    const own = await account();
    const second = await signIn(own.email, longWords);
    expect((await change(own.token, "wrong")).code).toBe("signInFailed");
    expect((await change(own.token, longWords)).code).toBeUndefined();
    expect((await office.ask("orders", own.token)).code).toBeUndefined();
    expect((await office.ask("orders", second)).code).toBe("unauthenticated");
    expect(await signIn(own.email, longWords)).toBe("signInFailed");
    const shared = await office.colleague("owner");
    expect((await change(shared.token, shared.passphrase)).code).toBe(
      "sharedAccount",
    );
  });

  it("is set with a code that only the browser of the sign-up gets", async () => {
    const own = await account();
    await request(own.email);
    const code = (await resetCode(own.guest))!;
    expect(code).toBeTruthy();
    for (const token of [own.token, await office.guest()])
      expect((await office.ask("messages", token)).data!["messages"]).toEqual(
        [],
      );
    expect((await reset(code, "short")).field).toBe("newPassphrase");
    expect((await reset(code)).code).toBeUndefined();
    expect((await reset(code)).code).toBe("linkExpired");
    expect((await office.ask("orders", own.token)).code).toBe(
      "unauthenticated",
    );
    expect(await signIn(own.email, "a brand new passphrase")).not.toContain(
      "signIn",
    );
  });

  it("keeps the code that arrived when the answer of the provider was lost", async () => {
    const own = await account();
    await request(own.email);
    office.emails.losesAnswers = true;
    await office.sendDue();
    office.emails.losesAnswers = false;
    await office.waitForNextAttempt();
    // The second attempt: the provider kept the first email.
    const code = (await resetCode(own.guest))!;
    // It is still one request of the three in an hour.
    const before = office.requested.length;
    for (let turn = 0; turn < 3; turn += 1) {
      if (turn === 2) expect((await reset(code)).code).toBe("linkExpired");
      await request(own.email);
    }
    expect(office.requested.length - before).toBe(2);
  });

  it("works with the code of a first attempt whose answer was lost", async () => {
    const own = await account();
    await request(own.email);
    office.emails.losesAnswers = true;
    await office.sendDue();
    office.emails.losesAnswers = false;
    await office.waitForNextAttempt();
    const code = (await resetCode(own.guest))!;
    expect((await reset(code)).code).toBeUndefined();
  });

  it("is not set with a code that is old or replaced", async () => {
    const own = await account();
    await request(own.email);
    const first = (await resetCode(own.guest))!;
    await request(own.email);
    const second = (await resetCode(own.guest))!;
    expect(second).not.toBe(first);
    expect((await reset(first)).code).toBe("linkExpired");
    await office.sql.query(
      `update "OneTimeToken" set expires = now() - interval '1 second'`,
    );
    expect((await reset(second)).code).toBe("linkExpired");
  });

  it("gives the same answer for every address, and at most 3 emails", async () => {
    const own = await account();
    const shared = await office.colleague("owner");
    const before = office.requested.length;
    for (const email of [
      "nobody@example.com",
      shared.email,
      "no\0thing",
      ...Array<string>(5).fill(own.email),
    ])
      expect((await request(email)).data).toEqual({
        requestPasswordReset: true,
      });
    expect(office.requested.length - before).toBe(3);
  });
});

describe("an own organiser", () => {
  it("is one per account, and never of a demo account", async () => {
    const own = await account();
    const both = await Promise.all([start(own.token), start(own.token)]);
    expect(both.map((one) => one.code ?? "ok").toSorted()).toEqual([
      "ok",
      "organizerLimit",
    ]);
    const shared = await office.colleague("owner");
    expect((await start(shared.token)).code).toBe("sharedAccount");
  });

  it("names its concert, which only the link finds", async () => {
    const own = await organiser();
    const made = await create(own.token, own.organizerId, "Living room set");
    const id = concertOf(made.data);
    const shown = await office.ask("listed", own.token, { id });
    expect(shown.data!["organizerMusicEvent"]).toMatchObject({
      name: "Living room set",
      isListed: false,
      expires: null,
    });
    expect((await publish(own.token, id)).code).toBeUndefined();
    expect(await onTheSite(id)).toEqual([true, false, false]);
    const demo = await office.colleague("owner");
    const refused = await create(
      demo.token,
      writeId("Organization", office.organizerId),
      "My own words",
    );
    expect(refused.field).toBe("name");
  });

  it("has at most 50 concerts that are not over", async () => {
    const own = await organiser();
    for (let turn = 0; turn < 49; turn += 1)
      await create(own.token, own.organizerId);
    const last = await Promise.all([
      create(own.token, own.organizerId),
      create(own.token, own.organizerId),
    ]);
    expect(last.map((one) => one.code ?? "ok").toSorted()).toEqual([
      "concertLimit",
      "ok",
    ]);
  });

  it("sells nothing while it is blocked", async () => {
    const own = await organiser();
    const made = await create(own.token, own.organizerId, "Living room");
    const id = concertOf(made.data);
    const published = await publish(own.token, id);
    const [offer] = (
      published.data!["publishMusicEvent"] as { offers: { id: string }[] }
    ).offers;
    const concert = { id, offers: [offer!.id] };
    const guest = await office.guest();
    const held = (await office.place(guest, concert, [1])).order!.id;
    const draft = concertOf((await create(own.token, own.organizerId)).data);

    const setBlock = (name: "blockOrganizer" | "unblockOrganizer") =>
      office.ask(name, admin, {
        input: { organizerId: own.organizerId, reason: "Sells fake seats" },
      });
    expect((await setBlock("blockOrganizer")).code).toBeUndefined();
    expect(await onTheSite(id)).toEqual([false, false, false]);
    const late = await office.place(await office.guest(), concert, [1]);
    expect(late.code).toBe("notFound");
    expect((await create(own.token, own.organizerId)).code).toBe(
      "organizerBlocked",
    );
    expect((await publish(own.token, draft)).code).toBe("organizerBlocked");
    const offerInput = { input: { offerId: offer!.id } };
    expect((await office.ask("pause", own.token, offerInput)).code).toBe(
      undefined,
    );
    expect((await office.ask("resume", own.token, offerInput)).code).toBe(
      "organizerBlocked",
    );
    expect(
      (
        await office.ask("delete", own.token, {
          input: { musicEventId: draft, version: 1 },
        })
      ).code,
    ).toBeUndefined();
    expect(
      (await pay(guest, held, "late@example.com")).order?.orderStatus,
    ).toBe("paid");
    await setBlock("unblockOrganizer");
    expect(await onTheSite(id)).toEqual([true, false, false]);
  });
});

describe("support and admin", () => {
  it("can look, and nobody else", async () => {
    const guest = await office.guest();
    const orderId = await hold(guest);
    const own = await account(true, guest);
    for (const token of [support, admin])
      expect(await platform(token, orderId)).toEqual(["ok", "ok", "ok"]);
    const owner = await office.colleague("owner");
    for (const token of [owner.token, own.token])
      expect(await platform(token, orderId)).toEqual(
        Array(3).fill("forbidden"),
      );
    for (const token of [undefined, guest])
      expect(await platform(token, orderId)).toEqual(
        Array(3).fill("unauthenticated"),
      );
    const { data } = await office.ask("platformOrder", support, {
      id: orderId,
    });
    expect(data!["platformOrder"]).toMatchObject({
      order: { id: orderId },
      customerEmail: null,
      account: { email: own.email },
    });
  });

  it("see every concert, but only admin sees the income, and neither changes it", async () => {
    const concert = await office.concert([5]);
    const organizerId = writeId("Organization", office.organizerId);
    for (const [token, income] of [
      [support, null],
      [admin, 0],
    ] as const) {
      const one = await office.asOrganizer(token, concert.id);
      expect(one!.sales.incomeInCents).toBe(income);
      expect(
        (
          await office.ask("organizerList", token, {
            organizerId,
            list: "upcoming",
          })
        ).code,
      ).toBeUndefined();
      expect(
        (
          await office.ask("pause", token, {
            input: { offerId: concert.offers[0] },
          })
        ).code,
      ).toBe("forbidden");
    }
    const unknown = writeId(
      "Organization",
      readId("Organization", organizerId)!.replace(/^./, "f"),
    );
    expect(
      (
        await office.ask("organizerList", support, {
          organizerId: unknown,
          list: "draft",
        })
      ).code,
    ).toBe("notFound");
  });

  it("let only an admin block, which stops every session at once", async () => {
    const own = await account();
    const userId = await idOf(own.email);
    expect((await block(support, userId)).code).toBe("forbidden");
    expect((await block(admin, userId, "no")).field).toBe("reason");
    for (const email of ["admin@example.com", "support@example.com"])
      expect((await block(admin, await idOf(email))).code).toBe("forbidden");
    expect((await block(admin, userId)).code).toBeUndefined();
    expect((await block(admin, userId)).code).toBeUndefined();
    expect((await office.ask("orders", own.token)).code).toBe(
      "unauthenticated",
    );
    expect(await signIn(own.email, longWords)).toBe("accountBlocked");
    expect(await signIn(own.email, "wrong")).toBe("signInFailed");
    await office.ask("unblockUser", admin, {
      input: { userId, reason: "It was a mistake" },
    });
    // The old session stays ended.
    expect((await office.ask("orders", own.token)).code).toBe(
      "unauthenticated",
    );
    expect(await signIn(own.email, longWords)).not.toBe("accountBlocked");
    const { rows } = await office.sql.query(
      `select action, reason from "AuditEntry" where "subjectId" = $1 order by id`,
      [readId("User", userId)],
    );
    expect(rows.map((row) => (row as { action: string }).action)).toEqual([
      "User.signedUp",
      "User.blocked",
      "User.unblocked",
    ]);
  });

  it("never write a password, a code or an address to the log", async () => {
    const lines: string[] = [];
    const spies = (["log", "error", "warn"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((line) => {
        lines.push(line as string);
      }),
    );
    const own = await account();
    await signIn(own.email, "a wrong secret passphrase");
    await office.ask("requestReset", undefined, {
      input: { email: own.email },
    });
    const code = (await resetCode(own.guest))!;
    for (const spy of spies) spy.mockRestore();
    const { rows } = await office.sql.query(
      `select * from "AuditEntry", "OneTimeToken"`,
    );
    for (const secret of [longWords, "a wrong secret", own.email, code]) {
      expect(lines.join()).not.toContain(secret);
      expect(JSON.stringify(rows)).not.toContain(secret);
    }
  });
});
