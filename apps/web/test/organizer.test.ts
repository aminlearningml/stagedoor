import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/organizer/[change]/route.ts";
import SalesPage from "../app/dashboard/concerts/[id]/page.tsx";
import ShareTicketsPage from "../app/dashboard/concerts/[id]/share/page.tsx";
import MoneyPage from "../app/dashboard/money/page.tsx";
import TeamPage from "../app/dashboard/team/page.tsx";
import type { OwnConcert } from "../lib/organizer.ts";
import { venueClock, venueMoment } from "../lib/venue-time.ts";
import { backendAnswers, shown } from "./visit.ts";

const cookies = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookies.has(name) ? { value: cookies.get(name) } : undefined,
  }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
}));
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));

beforeEach(() => {
  cookies.clear();
  cookies.set("dashboardSession", "my-account");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("the clock of the venue", () => {
  it("follows summer and winter time", () => {
    const zone = "Europe/Amsterdam";
    expect(venueMoment("2027-07-10T20:30", zone)).toBe(
      "2027-07-10T18:30:00.000Z",
    );
    expect(venueMoment("2027-01-10T20:30", zone)).toBe(
      "2027-01-10T19:30:00.000Z",
    );
    expect(venueClock("2027-07-10T18:30:00.000Z", zone)).toBe(
      "2027-07-10T20:30",
    );
  });

  it("has no time that the clock skips, and takes the first of two", () => {
    expect(venueMoment("2027-03-28T02:30", "Europe/Amsterdam")).toBeNull();
    expect(venueMoment("2027-10-31T02:30", "Europe/Amsterdam")).toBe(
      "2027-10-31T00:30:00.000Z",
    );
    expect(venueMoment("", "Europe/Amsterdam")).toBeNull();
  });
});

const places = [
  {
    id: "pla_1",
    name: "Paradiso",
    addressLocality: "Amsterdam",
    timeZone: "Europe/Amsterdam",
    priceCurrency: "EUR",
    maximumAttendeeCapacity: 1500,
    seatMap: [],
  },
];

const change = (name: string, body: object, origin = "http://web") =>
  POST(
    new Request(`http://web/api/organizer/${name}`, {
      method: "POST",
      headers: { host: "web", origin },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ change: name }) },
  );

describe("a change of the organiser", () => {
  const concert = {
    name: "",
    performerIds: ["mus_1"],
    placeId: "pla_1",
    seatMapId: "",
    date: "2027-07-10",
    doors: "19:00",
    start: "20:00",
    end: "00:30",
    capacity: "100",
    offers: [{ name: "Standing", price: "34,50", capacity: "", from: "" }],
  };

  it("sends what was typed as the backend wants it", async () => {
    const asked = backendAnswers({
      ConcertChoices: { places, musicGroups: [], offerNames: [] },
      CreateMusicEvent: { createMusicEvent: { id: "con_1" } },
    });
    const response = await change("save", { organizerId: "org_1", concert });
    expect(await response.json()).toEqual({ musicEventId: "con_1" });
    const sent = asked.at(-1)!;
    expect(sent.headers.get("authorization")).toBe("Bearer my-account");
    expect(sent.variables["input"]).toMatchObject({
      organizerId: "org_1",
      musicEvent: {
        name: null,
        startDate: "2027-07-10T18:00:00.000Z",
        doorTime: "2027-07-10T17:00:00.000Z",
        // After midnight is the next day.
        endDate: "2027-07-10T22:30:00.000Z",
        capacity: 100,
        offers: [{ priceInCents: 3450, capacity: 100, validThrough: null }],
      },
    });
  });

  it("names the field of a date that is missing", async () => {
    backendAnswers({
      ConcertChoices: { places, musicGroups: [], offerNames: [] },
    });
    const response = await change("save", {
      concert: { ...concert, date: "" },
    });
    expect(await response.json()).toEqual({
      code: "invalidInput",
      field: "startDate",
    });
  });

  it("is only for our own pages, and only one that we know", async () => {
    const asked = backendAnswers({});
    expect((await change("publish", {}, "http://other")).status).toBe(403);
    expect((await change("constructor", {})).status).toBe(404);
    expect(asked).toEqual([]);
  });
});

const sales = { capacity: 100, sold: 3, held: 0, left: 97 };
const published: OwnConcert = {
  id: `con_${"1".repeat(32)}`,
  name: "Amber Hollow",
  isListed: false,
  version: 2,
  eventStatus: "scheduled",
  datePublished: "2027-01-01T00:00:00Z",
  isExample: false,
  expires: null,
  hasStarted: false,
  doorTime: null,
  startDate: "2027-07-10T18:00:00Z",
  endDate: null,
  priceCurrency: "EUR",
  location: {
    id: "pla_1",
    name: "Paradiso",
    addressLocality: "Amsterdam",
    timeZone: "Europe/Amsterdam",
  },
  organizer: { id: "org_1", name: "Olga Presents" },
  performer: [{ id: "mus_1", name: "Amber Hollow" }],
  seatMap: null,
  offers: [
    {
      id: "typ_1",
      name: "Standing",
      priceInCents: 3450,
      customerPriceInCents: 3687,
      validFrom: "2027-01-01T00:00:00Z",
      validThrough: null,
      offerStatus: "active",
      availability: "inStock",
      seatMapArea: null,
      sales,
    },
  ],
  sales: { ...sales, incomeInCents: null },
  isCancellable: false,
  isPostponable: false,
  isMovable: false,
};

async function visit(permissions: string[], concert = published) {
  backendAnswers({
    CurrentUser: {
      currentUser: {
        id: "usr_1",
        name: "Olga Smit",
        email: "olga@example.com",
        isShared: false,
        organizationRole: [
          {
            roleName: "eventManager",
            permissions,
            organizer: concert.organizer,
          },
        ],
        platformRole: null,
      },
    },
    OrganizerConcert: { organizerMusicEvent: concert },
    ConcertRefunds: { musicEventRefunds: null },
  });
  return shown(
    await SalesPage({ params: Promise.resolve({ id: concert.id }) }),
  );
}

describe("the page of a concert", () => {
  it("offers only what the role allows", async () => {
    const reader = await visit([]);
    expect(reader.words).toContain("3 of 100 tickets sold.");
    expect(reader.words).not.toContain("Your income");
    expect(reader.buttons).not.toContain("Pause");
    expect(reader.link("Orders")).toBeUndefined();
    const pauser = await visit(["Offer.pause"]);
    expect(pauser.buttons).toContain("Pause");
  });

  it("lets only someone with the permission publish a draft", async () => {
    const draft = { ...published, datePublished: null };
    const editor = await visit(["MusicEvent.edit"], draft);
    expect(editor.buttons).toContain("Delete");
    expect(editor.buttons).not.toContain("Publish");
    expect(editor.words).toContain("Ask the owner.");
    const owner = await visit(["MusicEvent.publish"], draft);
    expect(owner.buttons).toContain("Publish");
  });
});

/** Someone who works for the organiser, with these permissions. */
const worker = (permissions: string[], more: object = {}) => ({
  CurrentUser: {
    currentUser: {
      id: "usr_1",
      name: "Olga Smit",
      email: "olga@example.com",
      isShared: false,
      organizationRole: [
        {
          roleName: "eventManager",
          permissions,
          organizer: published.organizer,
        },
      ],
      platformRole: null,
      ...more,
    },
  },
});
const noParams = { searchParams: Promise.resolve({}) };

describe("the team", () => {
  const team = {
    members: [
      {
        id: "mem_1",
        name: "Olga Smit",
        roleName: "owner",
        dateJoined: "2027-01-01T00:00:00Z",
      },
      {
        id: "mem_2",
        name: "Joris Bakker",
        roleName: "eventManager",
        dateJoined: "2027-01-02T00:00:00Z",
      },
    ],
    invitations: [
      {
        id: "tei_1",
        label: "Mila",
        invitationStatus: "open",
        expires: "2027-02-01T00:00:00Z",
      },
      {
        id: "tei_2",
        label: "Nobody",
        invitationStatus: "withdrawn",
        expires: "2027-02-01T00:00:00Z",
      },
    ],
  };

  it("lets the owner remove everyone but themselves, and take links back", async () => {
    backendAnswers({
      ...worker(["OrganizationRole.edit"]),
      Team: { organizerTeam: team },
    });
    const { html, words, buttons } = shown(await TeamPage(noParams));
    expect(buttons).toEqual(["Sign out", "Remove", "Make a link", "Take back"]);
    expect(html).toContain('aria-label="Remove Joris Bakker"');
    expect(words).not.toContain("Nobody");
  });

  it("asks nothing for an event manager, who can leave, or a demo account", async () => {
    backendAnswers(worker([]));
    expect(shown(await TeamPage(noParams)).buttons).toContain(
      "Leave this team",
    );
    backendAnswers(worker(["OrganizationRole.edit"], { isShared: true }));
    const demo = shown(await TeamPage(noParams));
    expect(demo.words).toContain("A demo account can't see or change the team");
    expect(demo.buttons).toEqual(["Sign out"]);
  });
});

describe("the money", () => {
  const answer = {
    Finance: {
      organizerFinance: {
        balances: [
          { priceCurrency: "EUR", totalInCents: 918_400, readyInCents: 0 },
        ],
        payoutAccount: {
          holderName: "Olga Smit",
          maskedNumber: "****4821",
          usableFrom: "2027-01-01T00:00:00Z",
        },
        payouts: [
          {
            id: "pay_1",
            dateCreated: "2027-01-01T00:00:00Z",
            payoutStatus: "complete",
            amountInCents: 742_000,
            priceCurrency: "EUR",
          },
        ],
      },
      balanceEntries: {
        entries: [
          {
            id: "bal_1",
            dateCreated: "2027-01-01T00:00:00Z",
            kind: "refund",
            amountInCents: -3200,
            priceCurrency: "EUR",
            musicEvent: { id: "con_1", name: "Amber Hollow" },
          },
        ],
        nextCursor: null,
      },
    },
  };

  it("is only for who may see payouts", async () => {
    backendAnswers(worker([]));
    const { words, link } = shown(await MoneyPage(noParams));
    expect(words).toContain("Only the owner sees the money.");
    expect(link("Money")).toBeUndefined();
  });

  it("shows what is left, the account and each entry", async () => {
    const may = ["Payout.view", "PayoutAccount.edit"];
    backendAnswers({ ...worker(may), ...answer });
    const { words, buttons } = shown(await MoneyPage(noParams));
    expect(words).toContain("€9,184.00 isn't paid out yet.");
    expect(words).toContain("Olga Smit, ****4821");
    expect(words).toContain("-€32.00");
    expect(words).toContain("€7,420.00");
    expect(buttons).toContain("Change account");
    backendAnswers({ ...worker(may, { isShared: true }), ...answer });
    expect(shown(await MoneyPage(noParams)).buttons).not.toContain(
      "Change account",
    );
  });
});

const visitShare = async (
  sharing: object | null,
  more: object = {},
  concert = published,
) => {
  const asked = backendAnswers({
    ...worker(["TicketInvitation.edit"], more),
    OrganizerConcert: { organizerMusicEvent: concert },
    ConcertSharing: { organizerMusicEvent: { sharing } },
  });
  const page = await ShareTicketsPage({
    params: Promise.resolve({ id: published.id }),
    searchParams: Promise.resolve({}),
  });
  return { ...shown(page), asked: asked.map((one) => one.name) };
};

describe("the tickets that an organiser shares", () => {
  it("asks for a number first, and offers no more than is left of it", async () => {
    const none = await visitShare({
      ticketLimit: 0,
      ticketsShared: 0,
      invitations: [],
    });
    expect(none.words).toContain("Choose first how many");
    expect(none.buttons).not.toContain("Make link");
    const some = await visitShare({
      ticketLimit: 5,
      ticketsShared: 3,
      invitations: [
        {
          id: "til_1",
          label: "Noa",
          kind: "gift",
          invitationStatus: "open",
          offerName: "Standing",
          ticketCount: 3,
          seats: [],
          expires: "2027-02-01T00:00:00Z",
        },
      ],
    });
    expect(some.buttons).toContain("Make link");
    expect(some.html).toContain('<option value="2">2</option>');
    expect(some.html).not.toContain('<option value="3">3</option>');
    expect(some.html).toContain('aria-label="Take back the link for Noa"');
  });

  it("asks for a number of tickets, and not for seats, in a standing area", async () => {
    const area = { id: "are_1", name: "Floor", kind: "standing" } as const;
    const { html, asked } = await visitShare(
      { ticketLimit: 2, ticketsShared: 0, invitations: [] },
      {},
      {
        ...published,
        offers: [{ ...published.offers[0]!, seatMapArea: area }],
      },
    );
    expect(html).toContain('<option value="2">2</option>');
    expect(asked).not.toContain("Seats");
  });

  it("tells two types with one name apart, and never calls a paid link a gift", async () => {
    const at = (id: string, name: string) => ({
      ...published.offers[0]!,
      id,
      seatMapArea: { id: `are_${id}`, name, kind: "standing" as const },
    });
    const { html, words } = await visitShare(
      {
        ticketLimit: 2,
        ticketsShared: 0,
        invitations: [
          {
            id: "til_1",
            label: "Noa",
            kind: "paid",
            invitationStatus: "accepted",
            offerName: "Gone",
            ticketCount: 1,
            seats: [],
            expires: "2027-02-01T00:00:00Z",
          },
        ],
      },
      {},
      { ...published, offers: [at("typ_1", "Floor"), at("typ_2", "Balcony")] },
    );
    expect(html).toContain("Standing, Floor</option>");
    expect(html).toContain("Standing, Balcony</option>");
    expect(words).toMatch(/1 × Gone Pays They pay Status Used/);
  });

  it("explains why a demo account can't", async () => {
    const demo = await visitShare(null, { isShared: true });
    expect(demo.words).toContain("A demo account can't share tickets");
    expect(demo.asked).not.toContain("ConcertSharing");
  });
});

it("refuses an empty number, which would close the sharing by accident", async () => {
  const asked = backendAnswers({});
  const response = await change("set-limit", { ticketLimit: "" });
  expect(await response.json()).toEqual({
    code: "invalidInput",
    field: "ticketLimit",
  });
  expect(asked).toEqual([]);
});

it("sends what was typed for a link and an account", async () => {
  const asked = backendAnswers({
    ShareOffer: { shareOffer: { code: "New_1", invitation: { id: "til_1" } } },
    SetPayoutAccount: { setPayoutAccount: { maskedNumber: "****5678" } },
  });
  const response = await change("share", {
    offerId: "typ_1",
    kind: "gift",
    label: " Noa ",
    ticketCount: "2",
    seatIds: ["sea_1", "sea_2"],
  });
  expect(await response.json()).toEqual({ linkCode: "New_1", linkId: "til_1" });
  expect(asked[0]!.variables["input"]).toEqual({
    offerId: "typ_1",
    kind: "gift",
    label: "Noa",
    ticketCount: 2,
    seatIds: ["sea_1", "sea_2"],
  });
  await change("payout-account", {
    organizerId: "org_1",
    holderName: "Olga",
    accountNumber: "test12345678",
  });
  expect(asked[1]!.variables["input"]).toMatchObject({
    accountNumber: "TEST12345678",
  });
});
