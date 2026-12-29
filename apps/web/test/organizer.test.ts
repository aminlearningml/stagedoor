import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/organizer/[change]/route.ts";
import SalesPage from "../app/dashboard/concerts/[id]/page.tsx";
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
