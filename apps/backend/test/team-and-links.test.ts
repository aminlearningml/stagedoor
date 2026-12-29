// Event managers, and the links of an organiser for unsold tickets (RFC-007, section 11).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { writeId } from "../src/ids.ts";
import { saveTerms } from "../src/modules/billing/index.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let admin: string;
let support: string;
const log = vi.spyOn(console, "log");

beforeAll(async () => {
  log.mockImplementation(() => {});
  office = await openBoxOffice();
  admin = await office.stagedoor("admin");
  support = await office.stagedoor("support");
});
afterAll(() => office.close());

type Query = Parameters<typeof office.ask>[0];

const data = async <Result>(
  query: Query,
  token: string | undefined,
  variables: object = {},
): Promise<Result> => {
  const answer = await office.ask(query, token, variables);
  expect(answer.code).toBeUndefined();
  return Object.values(answer.data!)[0] as Result;
};
const refused = async (
  query: Query,
  token: string | undefined,
  input: object,
) => (await office.ask(query, token, { input })).code;

async function organiser() {
  const uuid = await office.addOrganizer("Link Makers");
  const own = { isShared: false };
  const owner = await office.colleague("owner", uuid, own);
  const manager = await office.colleague("eventManager", uuid, own);
  return {
    uuid,
    id: writeId("Organization", uuid),
    owner: owner.token,
    ownerId: owner.id,
    manager: manager.token,
    shared: (await office.colleague("owner", uuid)).token,
  };
}
type Organiser = Awaited<ReturnType<typeof organiser>>;

/** A published concert with today's fee, and one type of 10.50 with 20 places. */
async function concert(by: Organiser, places = 20) {
  const made = await office.concert([places], {
    musicEvent: { organizerId: by.uuid, createdByUserId: by.ownerId },
  });
  await saveTerms(office.db, {
    musicEventId: made.uuid,
    organizerId: by.uuid,
    priceCurrency: "EUR",
  });
  return made;
}
type Concert = Awaited<ReturnType<typeof concert>>;

/** An account of its own, without a role. */
async function account() {
  const token = await office.guest();
  const email = `friend-${crypto.randomUUID()}@example.com`;
  const signed = await data<{ token: string }>("signUp", token, {
    input: {
      name: "Mila",
      email,
      passphrase: "a long enough passphrase",
      addsGuestOrders: false,
    },
  });
  return signed.token;
}

const invite = (by: Organiser, token = by.owner) =>
  office.ask("invite", token, {
    input: { organizerId: by.id, label: "Joris" },
  });
const invitation = async (by: Organiser) =>
  (await invite(by)).data!["createTeamInvitation"] as {
    code: string;
    invitation: { id: string };
  };

interface Team {
  members: { id: string; roleName: string }[];
  invitations: { invitationStatus: string }[];
}

describe("the team", () => {
  it("lets who has the link join once, publish, but not see the income", async () => {
    const by = await organiser();
    const { code } = await invitation(by);
    expect(await data("linkedTeam", undefined, { code })).toMatchObject({
      organizerName: "Link Makers",
      roleName: "eventManager",
    });

    const mila = await account();
    expect(await data("join", mila, { input: { code } })).toMatchObject({
      id: by.id,
    });
    // A second press, and someone else with the same link.
    expect(await refused("join", mila, { code })).toBeUndefined();
    expect(await refused("join", await account(), { code })).toBe(
      "linkExpired",
    );
    expect(await data("linkedTeam", undefined, { code })).toBeNull();
    const other = await invitation(by);
    expect(await refused("join", mila, { code: other.code })).toBe(
      "alreadyMember",
    );

    const at = await concert(by);
    const seen = await office.asOrganizer(mila, at.id);
    expect(seen!.sales.incomeInCents).toBeNull();
    await office.sql.query(
      `update "MusicEvent" set "datePublished" = null where id = $1`,
      [at.uuid],
    );
    await office.sql.query(
      `delete from "MusicEventTerms" where "musicEventId" = $1`,
      [at.uuid],
    );
    const published = await office.ask("publish", mila, {
      input: { musicEventId: at.id, version: 1 },
    });
    expect(published.code).toBeUndefined();

    // Their own organiser is still possible.
    expect(
      await refused("createOrganizer", mila, { name: "Mila Presents" }),
    ).toBeUndefined();
  });

  it("removes a manager at once, and lets one leave", async () => {
    const by = await organiser();
    const team = await data<Team>("team", by.owner, { organizerId: by.id });
    const manager = team.members.find(
      (one) => one.roleName === "eventManager",
    )!;
    const boss = team.members.find((one) => one.roleName === "owner")!;
    const remove = (memberId: string) => ({ organizerId: by.id, memberId });
    expect(await refused("removeMember", by.owner, remove(boss.id))).toBe(
      "forbidden",
    );
    expect(await refused("leave", by.owner, { organizerId: by.id })).toBe(
      "forbidden",
    );
    const at = await concert(by);
    for (let press = 0; press < 2; press += 1)
      expect(
        await refused("removeMember", by.owner, remove(manager.id)),
      ).toBeUndefined();
    expect(await office.asOrganizer(by.manager, at.id)).toBeNull();

    const next = await account();
    await data("join", next, { input: { code: (await invitation(by)).code } });
    expect(await data("leave", next, { input: { organizerId: by.id } })).toBe(
      true,
    );
    expect(await office.asOrganizer(next, at.id)).toBeNull();
    expect(await refused("leave", next, { organizerId: by.id })).toBe(
      "notFound",
    );
  });

  it("is only for the owner, and never for a shared account", async () => {
    const by = await organiser();
    const stranger = await organiser();
    const outsider = stranger.owner;
    const guest = await office.guest();
    expect(
      await refused("invite", undefined, { organizerId: by.id, label: "J" }),
    ).toBe("unauthenticated");
    for (const [token, code] of [
      [guest, "unauthenticated"],
      [by.manager, "forbidden"],
      [support, "forbidden"],
      [admin, "forbidden"],
      [outsider, "notFound"],
      [by.shared, "sharedAccount"],
    ] as const)
      expect([code, (await invite(by, token)).code]).toEqual([code, code]);
    expect(await data("team", outsider, { organizerId: by.id })).toBeNull();

    const { code, invitation: made } = await invitation(by);
    const sharedManager = await office.colleague("eventManager", by.uuid);
    expect(
      await refused("leave", sharedManager.token, { organizerId: by.id }),
    ).toBe("sharedAccount");
    expect(await refused("join", stranger.shared, { code })).toBe(
      "sharedAccount",
    );
    const withdraw = { teamInvitationId: made.id };
    expect(await refused("withdrawInvite", outsider, withdraw)).toBe(
      "notFound",
    );
    for (let press = 0; press < 2; press += 1)
      expect(
        await refused("withdrawInvite", by.owner, withdraw),
      ).toBeUndefined();
    expect(await refused("join", await account(), { code })).toBe(
      "linkExpired",
    );
    expect(await refused("join", await account(), { code: "wrong" })).toBe(
      "linkExpired",
    );
    const old = await invitation(by);
    await office.sql.query(
      `update "TeamInvitation" set expires = now() - interval '1 second'`,
    );
    expect(await refused("join", await account(), { code: old.code })).toBe(
      "linkExpired",
    );
    const { rows } = await office.sql.query(
      `select * from "TeamInvitation", "AuditEntry"`,
    );
    expect(JSON.stringify(rows)).not.toContain(old.code);
  });

  it("stops at 20 managers and open links", async () => {
    const by = await organiser();
    // One manager is there already.
    for (let made = 0; made < 19; made += 1)
      expect((await invite(by)).code).toBeUndefined();
    expect((await invite(by)).code).toBe("teamLimit");
  });
});

const setLimit = (token: string, at: Concert, ticketLimit: number) =>
  office.ask("setLimit", token, {
    input: { musicEventId: at.id, ticketLimit },
  });
const share = (
  token: string | undefined,
  at: Concert,
  ticketCount: number,
  kind = "paid",
) =>
  office.ask("share", token, {
    input: { offerId: at.offers[0], kind, label: "Noa", ticketCount },
  });
interface Shared {
  code: string;
  invitation: { id: string; invitationStatus: string };
}
async function link(by: Organiser, at: Concert, kind = "paid", count = 1) {
  const answer = await share(by.manager, at, count, kind);
  expect(answer.code).toBeUndefined();
  return answer.data!["shareOffer"] as Shared;
}
async function withLimit(limit = 10, places = 20) {
  const by = await organiser();
  const at = await concert(by, places);
  await setLimit(by.manager, at, limit);
  return { by, at };
}
interface Sharing {
  sharing: {
    ticketsShared: number;
    invitations: { invitationStatus: string }[];
  };
  sales: { sold: number; held: number; left: number; incomeInCents: number };
}
const sharingOf = (by: Organiser, at: Concert) =>
  data<Sharing>("sharing", by.owner, { id: at.id });
interface Taken {
  id: string;
  orderStatus: string;
  totalInCents: number;
  refundOption: string;
  orderedItem: {
    discountInCents: number;
    feeInCents: number;
    tickets: { id: string; ticketStatus: string }[];
  }[];
}
const take = (token: string, code: string, email?: string) =>
  office.ask("take", token, { input: { code, email } });
const taken = (answer: Awaited<ReturnType<typeof take>>) => {
  expect(answer.code).toBeUndefined();
  return answer.data!["acceptTicketInvitation"] as Taken;
};
const lateLinks = () =>
  office.sql.query(
    `update "Reservation" set expires = now() - interval '1 minute' where "orderId" is null and "reservationStatus" = 'hold';
     update "TicketInvitation" set expires = now() - interval '1 second' where "invitationStatus" = 'open'`,
  );

describe("links of an organiser", () => {
  it("holds the tickets, and a friend pays for them with the fee", async () => {
    const { by, at } = await withLimit();
    const { code } = await link(by, at, "paid", 2);
    expect((await sharingOf(by, at)).sales).toMatchObject({
      held: 2,
      left: 18,
    });
    const seen = await data<{ totalInCents: number }>(
      "linkedTickets",
      undefined,
      { code },
    );
    // 2 × (10.50 + 4% + 0.99)
    expect(seen.totalInCents).toBe(2 * (1050 + 141));

    const guest = await office.guest();
    expect((await take(guest, code, "noa@example.com")).field).toBe("email");
    const made = taken(await take(guest, code));
    expect(made).toMatchObject({
      orderStatus: "paymentDue",
      totalInCents: 2382,
    });
    expect(taken(await take(guest, code)).id).toBe(made.id);
    expect((await take(await office.guest(), code)).code).toBe("linkExpired");
    await office.pay(guest, made.id);
    const now = await sharingOf(by, at);
    expect(now.sales).toEqual({
      sold: 2,
      held: 0,
      left: 18,
      incomeInCents: 2100,
    });
    expect(now.sharing.ticketsShared).toBe(2);
    expect(await at.mismatches()).toEqual([]);
  });

  it("gives a gift at once, which can go back until the start without money", async () => {
    const { by, at } = await withLimit();
    const { code } = await link(by, at, "gift", 2);
    const guest = await office.guest();
    expect((await take(guest, code)).field).toBe("email");
    const made = taken(await take(guest, code, "noa@example.com"));
    expect(made).toMatchObject({
      orderStatus: "paid",
      totalInCents: 0,
      refundOption: "atOnce",
    });
    expect(made.orderedItem[0]).toMatchObject({
      discountInCents: 1050,
      feeInCents: 0,
    });
    expect((await sharingOf(by, at)).sales).toMatchObject({
      sold: 2,
      incomeInCents: 0,
    });
    for (const id of office.requested) await office.sendNow(id);
    const mail = [...office.emails.accepted.values()].at(-1)!;
    expect(mail.text).toContain("You got 2 tickets as a gift.");

    const back = await office.ask("requestRefund", guest, {
      input: {
        orderId: made.id,
        ticketIds: made.orderedItem[0]!.tickets.map((one) => one.id),
        reason: "ill",
      },
    });
    expect(back.code).toBeUndefined();
    const after = await sharingOf(by, at);
    expect(after.sales).toMatchObject({ sold: 0, held: 0, left: 20 });
    // Given back, so it can be shared again.
    expect(after.sharing.ticketsShared).toBe(0);
    for (const id of office.requested) await office.sendNow(id);
    expect([...office.emails.accepted.values()].at(-1)!.text).not.toContain(
      "€",
    );
    const { rows } = await office.sql.query(
      `select count(*)::int as total from "Refund" r join "Payment" p on p.id = r."paymentId" where p."orderId" is not null and r."amountInCents" = 0`,
    );
    expect(rows).toEqual([{ total: 0 }]);
  });

  it("never shares more than the organiser chose", async () => {
    const { by, at } = await withLimit(0);
    expect((await share(by.manager, at, 1)).code).toBe("shareLimit");
    expect((await setLimit(by.manager, at, 11)).field).toBe("ticketLimit");
    await setLimit(by.manager, at, 5);
    expect((await share(by.manager, at, 5)).field).toBe("ticketCount");
    const both = await Promise.all([
      share(by.manager, at, 3),
      share(by.owner, at, 3),
    ]);
    expect(both.map((one) => one.code ?? "made").toSorted()).toEqual([
      "made",
      "shareLimit",
    ]);
    expect((await setLimit(by.manager, at, 2)).field).toBe("ticketLimit");
    expect((await setLimit(by.manager, at, 3)).code).toBeUndefined();
  });

  it("gives the tickets back when a link is withdrawn, ends, or isn't paid", async () => {
    const { by, at } = await withLimit();
    const one = await link(by, at);
    const withdraw = { ticketInvitationId: one.invitation.id };
    for (let press = 0; press < 2; press += 1)
      expect(
        await refused("withdrawLink", by.manager, withdraw),
      ).toBeUndefined();
    expect((await take(await office.guest(), one.code)).code).toBe(
      "linkExpired",
    );

    const two = await link(by, at);
    await lateLinks();
    expect(
      await data("linkedTickets", undefined, { code: two.code }),
    ).toBeNull();
    await office.runJob();
    expect((await take(await office.guest(), two.code)).code).toBe(
      "linkExpired",
    );

    const three = await link(by, at);
    const guest = await office.guest();
    const made = taken(await take(guest, three.code));
    expect(
      await refused("withdrawLink", by.manager, {
        ticketInvitationId: three.invitation.id,
      }),
    ).toBe("linkUsed");
    await office.cancel(guest, made.id);

    const now = await sharingOf(by, at);
    expect(now.sales).toMatchObject({ sold: 0, held: 0, left: 20 });
    expect(now.sharing.ticketsShared).toBe(0);
    expect(now.sharing.invitations.map((row) => row.invitationStatus)).toEqual([
      "accepted",
      "expired",
      "withdrawn",
    ]);
    expect(await at.mismatches()).toEqual([]);
  });

  it("gives one link to one person, also when two take it at once", async () => {
    const { by, at } = await withLimit();
    const { code } = await link(by, at, "gift");
    const [first, second] = [await office.guest(), await office.guest()];
    const answers = await Promise.all([
      take(first, code, "one@example.com"),
      take(second, code, "two@example.com"),
    ]);
    expect(answers.map((one) => one.code ?? "got").toSorted()).toEqual([
      "got",
      "linkExpired",
    ]);
    expect((await sharingOf(by, at)).sales.sold).toBe(1);
  });

  it("leaves no link and no ticket after a cancellation", async () => {
    const { by, at } = await withLimit();
    const open = await link(by, at);
    const gift = await link(by, at, "gift");
    const paid = await link(by, at);
    const guest = await office.guest();
    const got = taken(await take(guest, gift.code, "gift@example.com"));
    const due = await office.guest();
    taken(await take(due, paid.code));
    await data("cancelConcert", by.owner, {
      input: { musicEventId: at.id, version: 1 },
    });
    expect((await take(await office.guest(), open.code)).code).toBe(
      "linkExpired",
    );
    await office.handleChanges();
    await office.runJob();
    const now = await sharingOf(by, at);
    expect(now.sales).toMatchObject({ sold: 0, held: 0, left: 20 });
    expect(
      now.sharing.invitations.map((row) => row.invitationStatus).toSorted(),
    ).toEqual(["accepted", "accepted", "withdrawn"]);
    for (const id of office.requested) await office.sendNow(id);
    const mail = [...office.emails.accepted.values()].findLast(
      (one) => one.to === "gift@example.com",
    )!;
    expect(mail.subject).toContain("Cancelled");
    expect(mail.text).not.toContain("money");
    expect(got.id).toBeDefined();
    const { rows } = await office.sql.query(
      `select "dateHandled" from "MusicEventChange" where "musicEventId" = $1`,
      [at.uuid],
    );
    expect(rows[0]!.dateHandled).not.toBeNull();
  });

  it("is only for who works there, and stops while the organiser is blocked", async () => {
    const { by, at } = await withLimit();
    const outsider = (await organiser()).owner;
    for (const [token, code] of [
      [undefined, "unauthenticated"],
      [await office.guest(), "unauthenticated"],
      [support, "forbidden"],
      [admin, "forbidden"],
      [outsider, "notFound"],
      [by.shared, "sharedAccount"],
    ] as const) {
      expect([code, (await share(token, at, 1)).code]).toEqual([code, code]);
      if (token)
        expect([code, (await setLimit(token, at, 1)).code]).toEqual([
          code,
          code,
        ]);
    }
    expect(
      (await data<{ sharing: unknown }>("sharing", by.shared, { id: at.id }))
        .sharing,
    ).toBeNull();
    const made = await link(by, at);
    const withdraw = { ticketInvitationId: made.invitation.id };
    expect(await refused("withdrawLink", outsider, withdraw)).toBe("notFound");

    await data("blockOrganizer", admin, {
      input: { organizerId: by.id, reason: "for a test" },
    });
    expect((await share(by.manager, at, 1)).code).toBe("organizerBlocked");
    expect((await invite(by)).code).toBe("organizerBlocked");
    expect((await take(await office.guest(), made.code)).code).toBe(
      "linkExpired",
    );
    expect(await refused("withdrawLink", by.manager, withdraw)).toBeUndefined();
  });

  it("stops the links of a manager who was removed", async () => {
    const { by, at } = await withLimit();
    const { code } = await link(by, at, "gift");
    const team = await data<Team>("team", by.owner, { organizerId: by.id });
    const manager = team.members.find(
      (one) => one.roleName === "eventManager",
    )!;
    await data("removeMember", by.owner, {
      input: { organizerId: by.id, memberId: manager.id },
    });
    expect(await data("linkedTickets", undefined, { code })).toBeNull();
    expect(
      (await take(await office.guest(), code, "noa@example.com")).code,
    ).toBe("linkExpired");
  });

  it("leaves no ticket when someone takes a link while the owner cancels", async () => {
    const { by, at } = await withLimit();
    const gift = await link(by, at, "gift");
    const paid = await link(by, at);
    const [first, second] = [await office.guest(), await office.guest()];
    await Promise.all([
      take(first, gift.code, "one@example.com"),
      take(second, paid.code),
      data("cancelConcert", by.owner, {
        input: { musicEventId: at.id, version: 1 },
      }),
    ]);
    await office.handleChanges();
    await office.runJob();
    const now = await sharingOf(by, at);
    expect(now.sales).toMatchObject({ sold: 0, held: 0, left: 20 });
    expect(
      now.sharing.invitations.map((row) => row.invitationStatus),
    ).not.toContain("open");
  });

  it("isn't done with a cancellation while a link is still open", async () => {
    const { by, at } = await withLimit();
    const open = await link(by, at);
    await data("cancelConcert", by.owner, {
      input: { musicEventId: at.id, version: 1 },
    });
    const handled = async () =>
      (
        await office.sql.query(
          `select "dateHandled" from "MusicEventChange" where "musicEventId" = $1`,
          [at.uuid],
        )
      ).rows[0]!.dateHandled;
    // Someone is taking the link right now, so the job can't end it.
    await office.sql.query("begin");
    await office.sql.query(
      `select 1 from "TicketInvitation" where "musicEventId" = $1 for update`,
      [at.uuid],
    );
    await office.handleChanges();
    await office.sql.query("rollback");
    expect(await handled()).toBeNull();
    await office.handleChanges();
    expect(await handled()).not.toBeNull();
    expect((await take(await office.guest(), open.code)).code).toBe(
      "linkExpired",
    );
  });

  it("keeps one answer when a link is taken and withdrawn at once", async () => {
    const { by, at } = await withLimit();
    const made = await link(by, at, "gift");
    const guest = await office.guest();
    const [got, gone] = await Promise.all([
      take(guest, made.code, "one@example.com"),
      office.ask("withdrawLink", by.manager, {
        input: { ticketInvitationId: made.invitation.id },
      }),
    ]);
    expect([got.code, gone.code]).toContain(undefined);
    expect([got.code, gone.code].filter(Boolean)).toHaveLength(1);
    expect((await sharingOf(by, at)).sales.sold).toBe(got.code ? 0 : 1);
    expect(await at.mismatches()).toEqual([]);
  });

  it("puts the tickets back on sale when the friend doesn't pay in time", async () => {
    const { by, at } = await withLimit();
    const { code } = await link(by, at);
    const guest = await office.guest();
    const made = taken(await take(guest, code));
    await office.timeIsUp(at, 10);
    await office.runJob();
    expect((await office.pay(guest, made.id)).code).toBe("orderClosed");
    expect((await sharingOf(by, at)).sales).toMatchObject({
      sold: 0,
      held: 0,
      left: 20,
    });
  });
});
