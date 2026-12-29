// The links that give tickets or a place in a team: their codes, and whose session goes along.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as withdraw } from "../app/api/ticket-links/[id]/withdraw/route.ts";
import { POST as share } from "../app/api/tickets/[id]/share/route.ts";
import { POST as join } from "../app/join/accept/route.ts";
import { GET as openTeam } from "../app/join/route.ts";
import JoinPage from "../app/join/team/page.tsx";
import { POST as take } from "../app/tickets-for-you/accept/route.ts";
import { GET as openTickets } from "../app/tickets-for-you/route.ts";
import TicketsPage from "../app/tickets-for-you/ticket/page.tsx";
import { teamLink, ticketsLink } from "../lib/links.ts";
import { backendAnswers, shown } from "./visit.ts";

const cookies = new Map<string, string>();
const kept: { name: string; value: string; options: object }[] = [];
const deleted: unknown[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookies.has(name) ? { value: cookies.get(name) } : undefined,
    set: (name: string, value: string, options: object) =>
      void kept.push({ name, value, options }),
    delete: (what: unknown) => void deleted.push(what),
  }),
}));
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));

beforeEach(() => {
  cookies.clear();
  kept.length = 0;
  deleted.length = 0;
  cookies.set("session", "my-guest");
  cookies.set("ticketsCode", "Tickets_1");
  cookies.set("teamCode", "Team_1");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const change = (body: object = {}, origin = "https://stagedoor.example") =>
  new Request("http://inside:3000/x", {
    method: "POST",
    headers: { host: "stagedoor.example", origin },
    body: JSON.stringify(body),
  });
const at = (id: string) => ({ params: Promise.resolve({ id }) });

const account = (more: object = {}) => ({
  CurrentUser: {
    currentUser: {
      name: "Mila",
      email: "mila@example.com",
      isShared: false,
      ...more,
    },
  },
});
const tickets = {
  musicEvent: {
    id: "con_1",
    name: "Amber Hollow",
    eventStatus: "scheduled",
    startDate: "2027-07-10T18:00:00Z",
    location: {
      name: "Paradiso",
      addressLocality: "Amsterdam",
      timeZone: "Europe/Amsterdam",
    },
  },
  offerName: "Balcony",
  kind: "paid",
  ticketCount: 2,
  seats: [
    { rowName: "B", seatNumber: 11 },
    { rowName: "B", seatNumber: 12 },
  ],
  totalInCents: 8622,
  priceCurrency: "EUR",
  expires: "2027-07-01T18:00:00Z",
};
const LinkedTickets = { linkedTicketInvitation: tickets };
const LinkedTeam = {
  linkedTeamInvitation: {
    organizerName: "Olga Presents",
    roleName: "eventManager",
    expires: "2027-07-01T18:00:00Z",
  },
};

describe("a link that someone opens", () => {
  it.each([
    [openTickets, "ticketsCode", "/tickets-for-you", "/tickets-for-you/ticket"],
    [openTeam, "teamCode", "/join", "/join/team"],
  ])("loses its code at once: %#", async (open, name, path, page) => {
    const asked = backendAnswers({});
    const answer = await open(
      new Request(`http://inside:3000${path}?code=Abc_1-2`),
    );
    expect(answer.status).toBe(303);
    expect(answer.headers.get("location")).toBe(page);
    expect(answer.headers.get("referrer-policy")).toBe("no-referrer");
    expect(kept).toMatchObject([
      { name, value: "Abc_1-2", options: { httpOnly: true, path } },
    ]);
    // So a program that makes a preview uses nothing up.
    expect(asked).toEqual([]);
  });

  it("never sends its code to the backend in an address", async () => {
    backendAnswers({ LinkedTickets, LinkedTeam });
    await ticketsLink.look();
    await teamLink.look();
    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    for (const [address, init] of calls) {
      expect((address as URL).href).not.toMatch(/_1/);
      expect(init!.body).toMatch(/_1/);
    }
  });
});

const mark = async () => {
  backendAnswers({ LinkedTickets });
  return (await ticketsLink.look())!.mark;
};

describe("taking tickets", () => {
  const taken = {
    AcceptTicketInvitation: { acceptTicketInvitation: { id: "ord_1" } },
  };

  it("uses the code of the cookie as the guest, and forgets it", async () => {
    const body = {
      mark: await mark(),
      accountEmail: null,
      email: "a@example.com",
      code: "other",
    };
    const asked = backendAnswers(taken);
    const answer = await take(change(body));
    expect(await answer.json()).toEqual({ orderId: "ord_1" });
    expect(asked[0]!.variables).toEqual({
      input: { code: "Tickets_1", email: "a@example.com" },
    });
    expect(asked[0]!.headers.get("authorization")).toBe("Bearer my-guest");
    expect(deleted).toEqual([
      { name: "ticketsCode", path: "/tickets-for-you" },
    ]);
  });

  it.each([
    [false, "Bearer my-account"],
    // A demo account buys nothing.
    [true, "Bearer my-guest"],
  ])("with an account, shared: %s, sends %s", async (isShared, token) => {
    const body = {
      mark: await mark(),
      accountEmail: isShared ? null : "mila@example.com",
    };
    cookies.set("dashboardSession", "my-account");
    const asked = backendAnswers({ ...account({ isShared }), ...taken });
    await take(change(body));
    expect(asked.at(-1)!.headers.get("authorization")).toBe(token);
  });

  it("takes nothing that the page didn't show, or for another site", async () => {
    const shownMark = await mark();
    cookies.set("ticketsCode", "Another_1");
    const asked = backendAnswers({});
    expect(await (await take(change({ mark: shownMark }))).json()).toEqual({
      code: "otherLink",
    });
    expect(
      (await take(change({ mark: shownMark }, "https://a.example"))).status,
    ).toBe(403);
    expect(asked).toEqual([]);
  });

  it.each([
    ["an account, and now a guest", "mila@example.com", false],
    ["a guest, and now an account", null, true],
    ["another account", "ben@example.com", true],
  ])("takes nothing when the page asked %s", async (_, accountEmail, isIn) => {
    const body = { mark: await mark(), accountEmail };
    if (isIn) cookies.set("dashboardSession", "my-account");
    backendAnswers(account());
    for (const send of [take, join]) {
      if (send === join) {
        backendAnswers({ LinkedTeam });
        body.mark = (await teamLink.look())!.mark;
        backendAnswers(account());
      }
      expect(await (await send(change(body))).json()).toEqual({
        code: "otherSession",
      });
    }
    expect(deleted).toEqual([]);
  });

  it("keeps the link after a no, so someone can try again", async () => {
    const body = { mark: await mark(), accountEmail: null };
    backendAnswers({ AcceptTicketInvitation: "alreadyHolding" });
    expect(await (await take(change(body))).json()).toEqual({
      code: "alreadyHolding",
    });
    expect(deleted).toEqual([]);
  });
});

describe("the page with tickets for you", () => {
  it("says what they are and what they cost, before anyone decides", async () => {
    backendAnswers({ LinkedTickets });
    const { words, rows, buttons, html } = shown(await TicketsPage());
    expect(words).toContain("You can have 2 tickets for Amber Hollow");
    expect(rows).toContain("Ticket 2 × Balcony. Row B, seats 11 and 12");
    expect(rows).toContain("You pay €86.22");
    expect(buttons).toEqual(["Take these tickets"]);
    expect(html).not.toContain("Tickets_1");
    // They give the address when they pay.
    expect(words).not.toContain("Made-up email address");
  });

  it("asks a guest for an address with a gift, and not an account", async () => {
    const gift = {
      linkedTicketInvitation: { ...tickets, kind: "gift", totalInCents: 0 },
    };
    backendAnswers({ LinkedTickets: gift });
    expect(shown(await TicketsPage()).words).toContain("Made-up email address");
    cookies.set("dashboardSession", "my-account");
    backendAnswers({ LinkedTickets: gift, ...account() });
    const { words } = shown(await TicketsPage());
    expect(words).not.toContain("Made-up email address");
    expect(words).toContain("mila@example.com");
  });

  it("says the same for every link that doesn't work", async () => {
    backendAnswers({ LinkedTickets: { linkedTicketInvitation: null } });
    expect(shown(await TicketsPage()).words).toContain("doesn't work any more");
    cookies.delete("ticketsCode");
    backendAnswers({});
    expect(shown(await TicketsPage()).words).toContain("doesn't work any more");
  });
});

describe("the page to join a team", () => {
  it("lets only an own account join", async () => {
    backendAnswers({ LinkedTeam });
    const guest = shown(await JoinPage());
    expect(guest.words).toContain("Work for Olga Presents");
    expect(guest.words).toContain("as event manager.");
    expect(guest.buttons).toEqual([]);
    expect(guest.link("Create an account")).toBe(
      "/sign-up?next=%2Fjoin%2Fteam",
    );
    cookies.set("dashboardSession", "my-account");
    backendAnswers({ LinkedTeam, ...account({ isShared: true }) });
    const demo = shown(await JoinPage());
    expect(demo.buttons).toEqual([]);
    expect(demo.words).toContain("You use a demo account now");
    backendAnswers({ LinkedTeam, ...account() });
    const own = shown(await JoinPage());
    expect(own.words).toContain("You join as Mila.");
    expect(own.buttons).toEqual(["Join the team"]);
  });

  it("joins with the account, and only the team that it showed", async () => {
    backendAnswers({ LinkedTeam });
    const { mark: teamMark } = (await teamLink.look())!;
    const body = { mark: teamMark, accountEmail: "mila@example.com" };
    cookies.set("dashboardSession", "my-account");
    const asked = backendAnswers({
      ...account(),
      AcceptTeamInvitation: { acceptTeamInvitation: { id: "org_1" } },
    });
    expect(await (await join(change(body))).json()).toEqual({
      organizerId: "org_1",
    });
    expect(asked.at(-1)!.variables).toEqual({ input: { code: "Team_1" } });
    expect(asked.at(-1)!.headers.get("authorization")).toBe(
      "Bearer my-account",
    );
    expect(deleted).toEqual([{ name: "teamCode", path: "/join" }]);
    cookies.set("teamCode", "Another_1");
    expect(await (await join(change(body))).json()).toEqual({
      code: "otherLink",
    });
    expect(asked).toHaveLength(2);
  });
});

describe("the link of a customer", () => {
  it("is made and taken back by who bought the ticket", async () => {
    const asked = backendAnswers({
      ShareTicket: {
        shareTicket: { code: "New_1", invitation: { id: "til_1" } },
      },
      WithdrawTicketInvitation: { withdrawTicketInvitation: { id: "til_1" } },
    });
    const body = { kind: "gift", label: "Noa", ticketId: "tic_2" };
    const made = await share(change(body), at("tic_1"));
    expect(await made.json()).toEqual({
      linkCode: "New_1",
      linkId: "til_1",
    });
    expect(made.headers.get("cache-control")).toBe("no-store");
    expect(asked[0]!.variables).toEqual({
      input: { ticketId: "tic_1", kind: "gift", label: "Noa" },
    });
    await withdraw(change(), at("til_1"));
    expect(asked[1]!.variables).toEqual({
      input: { ticketInvitationId: "til_1" },
    });
    for (const one of asked)
      expect(one.headers.get("authorization")).toBe("Bearer my-guest");
    for (const send of [share, withdraw])
      expect(
        (await send(change(body, "https://a.example"), at("tic_1"))).status,
      ).toBe(403);
    expect(asked).toHaveLength(2);
  });
});
