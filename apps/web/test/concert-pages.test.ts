import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConcertNotFound from "../app/concerts/[id]/not-found.tsx";
import { Refusal } from "../app/concerts/[id]/hold-button.tsx";
import SeatsPage from "../app/concerts/[id]/seats/page.tsx";
import ConcertPage, { generateMetadata } from "../app/concerts/[id]/page.tsx";
import FrontPage from "../app/page.tsx";
import type { ConcertPage as List } from "../lib/concert-list.ts";
import type { Concert } from "../lib/concert.ts";
import { backendAnswers, shown } from "./visit.ts";

// Next.js gives these only to a page that it shows itself.
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
}));
vi.mock("../app/keep-fresh.tsx", () => ({ KeepFresh: () => null }));
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// These tests run in Auckland, where this moment is Monday 12 July.
const lateInNewYork = {
  startDate: "2027-07-11T02:30:00Z",
  day: "Saturday 10 July 2027",
};

type Offer = Concert["offers"][number];
const offer = (name: string, more: Partial<Offer> = {}): Offer => ({
  id: `off_${name}`,
  name,
  priceInCents: 5500,
  priceCurrency: "EUR",
  feeInCents: 300,
  seatMapArea: null,
  validFrom: "2027-01-01T09:00:00Z",
  availability: "inStock",
  ...more,
});

let lastConcert = 0;
/** The web app remembers a concert for 10 seconds, so each test gets another ID. */
const newId = () => `con_${String(++lastConcert).padStart(32, "0")}`;

const concert = (more: Partial<Concert> = {}): Concert => ({
  id: newId(),
  name: "Juniper & the Tides",
  eventStatus: "scheduled",
  hasStarted: false,
  doorTime: "2027-07-10T17:00:00Z",
  startDate: "2027-07-10T18:30:00Z",
  endDate: "2027-07-10T21:00:00Z",
  location: {
    name: "AFAS Live",
    streetAddress: "Johan Cruijff Boulevard 590",
    addressLocality: "Amsterdam",
    timeZone: "Europe/Amsterdam",
  },
  organizer: { name: "Night Owls" },
  performer: [
    { id: "1", name: "Juniper & the Tides" },
    { id: "2", name: "Ivy Calder" },
  ],
  offers: [offer("Balcony seat")],
  lastChange: null,
  ...more,
});

const newYork = {
  name: "Bowery Ballroom",
  streetAddress: "6 Delancey Street",
  addressLocality: "New York",
  timeZone: "America/New_York",
};

async function visitConcert(more: Partial<Concert> = {}) {
  const musicEvent = concert(more);
  backendAnswers({ Concert: { musicEvent } });
  const params = Promise.resolve({ id: musicEvent.id });
  return shown(await ConcertPage({ params }));
}

describe("the page of a concert", () => {
  it("says who plays, where, and when in the time of the venue", async () => {
    const { rows, words } = await visitConcert();
    expect(words).toContain("Juniper & the Tides");
    expect(rows).toEqual([
      "Date Saturday 10 July 2027",
      "Doors open 19:00",
      "Starts 20:30",
      "Ends 23:00",
      "Who plays Juniper & the Tides, Ivy Calder",
      "Venue AFAS Live",
      "Address Johan Cruijff Boulevard 590, Amsterdam",
      "Organiser Night Owls",
      expect.stringMatching(/^Balcony seat €55\.00/),
    ]);
  });

  it("has the name of the concert as its title", async () => {
    const musicEvent = concert();
    backendAnswers({ Concert: { musicEvent } });
    const params = Promise.resolve({ id: musicEvent.id });
    expect(await generateMetadata({ params })).toEqual({
      title: "Juniper & the Tides",
    });
  });

  it("shows the date of the venue for a late concert far away", async () => {
    const { rows } = await visitConcert({
      startDate: lateInNewYork.startDate,
      endDate: "2027-07-11T04:45:00Z",
      location: newYork,
    });
    expect(rows).toContain(`Date ${lateInNewYork.day}`);
    expect(rows).toContain("Starts 22:30");
    expect(rows).toContain("Ends 00:45");
  });

  it("leaves out the end and the doors when nobody knows them", async () => {
    const { rows } = await visitConcert({ endDate: null, doorTime: null });
    expect(rows).toContain("Starts 20:30");
    expect(rows.join()).not.toMatch(/Ends|Doors open/);
  });

  it.each([
    ["soldOut", "Sold out"],
    ["salePaused", "Sale paused"],
    ["saleEnded", "Sale ended"],
    ["onSaleLater", "On sale from Saturday 10 July 2027"],
  ] as const)(
    "says what is up with a ticket type that is %s, and doesn't sell it",
    async (availability, label) => {
      const { rows, buttons, words } = await visitConcert({
        offers: [
          offer("Standing", {
            availability,
            validFrom: lateInNewYork.startDate,
          }),
        ],
        location: newYork,
      });
      expect(rows).toContain(`Standing ${label} €55.00 with €3.00 fee`);
      expect(buttons).toEqual([]);
      expect(words).not.toContain("Turn on JavaScript");
    },
  );

  it("sells a ticket type with few left, next to one that is sold out", async () => {
    const { rows, buttons, words } = await visitConcert({
      offers: [
        offer("Standing", { availability: "soldOut" }),
        offer("Seated", { availability: "limitedAvailability" }),
      ],
    });
    expect(rows).toContain("Standing Sold out €55.00 with €3.00 fee");
    expect(rows.at(-1)).toMatch(/^Seated Few left €55\.00/);
    expect(buttons).toEqual(["−", "+", "Use code", "Hold tickets"]);
    // Only someone whose browser runs no scripts sees this.
    expect(words).toContain("Turn on JavaScript to hold tickets.");
  });

  it("still says when a cancelled concert was to be", async () => {
    const { rows, words } = await visitConcert({ eventStatus: "cancelled" });
    expect(words).toContain("Cancelled");
    expect(rows).toContain("Date Saturday 10 July 2027");
  });

  it("doesn't show the old date of a postponed concert", async () => {
    const { words } = await visitConcert({ eventStatus: "postponed" });
    expect(words).toContain("Postponed. The new date isn't known yet.");
    expect(words).not.toMatch(/July|20:30/);
  });

  it("shows the new date of a concert that was moved", async () => {
    const { rows, words } = await visitConcert({ eventStatus: "rescheduled" });
    expect(words).toContain("New date");
    expect(rows).toContain("Date Saturday 10 July 2027");
  });

  it.each([
    [
      { kind: "rescheduled", previousStartDate: lateInNewYork.startDate },
      "Moved from Saturday 10 July 2027",
    ],
    [
      { kind: "placeChanged", previousLocation: { name: "Paradiso" } },
      "Moved from Paradiso",
    ],
  ] as const)("says what changed after %o", async (change, news) => {
    const { words } = await visitConcert({
      eventStatus: "rescheduled",
      lastChange: {
        previousStartDate: null,
        previousLocation: null,
        ...change,
      },
      location: newYork,
    });
    expect(words).toContain(news);
  });

  it("says which part of the price is our fee, and leads to the numbered seats", async () => {
    const id = newId();
    const { rows, link } = await visitConcert({
      id,
      offers: [
        offer("Balcony", { seatMapArea: { id: "sma_1", kind: "seated" } }),
      ],
    });
    expect(rows).toContain(
      "Balcony €55.00 with €3.00 fee Numbered seats Choose seats",
    );
    expect(link("Choose seats")).toBe(`/concerts/${id}/seats?part=off_Balcony`);
  });

  it.each([
    ["the backend doesn't know", newId()],
    ["can't exist", "nothing-here"],
  ])("isn't there for an address that %s", async (_what, id) => {
    backendAnswers({ Concert: { musicEvent: null } });
    const params = Promise.resolve({ id });
    await expect(ConcertPage({ params })).rejects.toThrow(/404/);
    expect(await generateMetadata({ params })).toEqual({ title: "Not found" });
    const page = shown(await ConcertNotFound());
    expect(page.words).toContain("We can't find this concert.");
    expect(page.link("All concerts")).toBe("/");
  });
});

const seat = (id: string, seatNumber: number) => ({
  id,
  rowName: "B",
  seatNumber,
  x: seatNumber - 1,
  y: 1,
  isAccessible: seatNumber === 1,
});

const seated = (name: string, more: Partial<Offer> = {}) =>
  offer(name, {
    seatMapArea: { id: `sma_${name}`, kind: "seated" },
    ...more,
  });

async function visitSeats(offers: Offer[], part?: string) {
  const musicEvent = concert({ offers });
  const asked = backendAnswers({
    Concert: { musicEvent },
    Seats: { seats: [seat("sea_1", 1), seat("sea_2", 2)] },
    TakenSeats: { takenSeatIds: ["sea_2"] },
  });
  const page = await SeatsPage({
    params: Promise.resolve({ id: musicEvent.id }),
    searchParams: Promise.resolve({ part }),
  });
  return { ...shown(page), asked, id: musicEvent.id };
}

describe("choosing seats", () => {
  it("shows every seat of the chosen part, and which ones are taken", async () => {
    const { html, asked, link, id } = await visitSeats(
      [seated("Balcony"), seated("Block 101")],
      "off_Block 101",
    );
    expect(html).toContain('aria-label="Row B, seat 1, Room for a wheelchair"');
    expect(html).toMatch(
      /aria-label="Row B, seat 2, Taken"[^>]*aria-disabled="true"/,
    );
    expect(asked.at(-1)!.variables).toEqual({
      musicEventId: id,
      seatMapAreaId: "sma_Block 101",
    });
    expect(link("Back to the concert")).toBe(`/concerts/${id}`);
  });

  it("offers only parts that are for sale", async () => {
    const { words } = await visitSeats([
      seated("Balcony", { availability: "soldOut" }),
      seated("Block 102"),
      offer("Standing"),
    ]);
    expect(words).toContain("Block 102, €55.00");
    expect(words).not.toMatch(/Balcony|Standing/);
  });

  it("says so when there are no seats to choose", async () => {
    const { words } = await visitSeats([offer("Standing")]);
    expect(words).toContain("There are no numbered seats for sale");
  });
});

describe("holding tickets that can't be held", () => {
  it.each([
    ["soldOut", "Not enough tickets left. Choose fewer, or another type."],
    ["notForSale", "These tickets aren't on sale any more."],
    ["alreadyHolding", "You already hold tickets for this concert."],
    [
      "seatTaken",
      "Someone else just took one of these seats. Choose your seats again.",
    ],
    ["codeNotValid", "The discount code doesn't work any more."],
    ["keyReused", "We couldn't hold these tickets."],
  ])("says why after %s", (code, words) => {
    const { html, ...page } = shown(
      createElement(Refusal, { answer: { code } }),
    );
    expect(page.words).toContain(words);
    expect(html).toContain('role="alert"');
  });
});

type Listed = List["musicEvents"][number];
const listed = (more: Partial<Listed> = {}): Listed => ({
  id: "con_1",
  name: "Vantablack Disco",
  eventStatus: "scheduled",
  startDate: lateInNewYork.startDate,
  availability: "inStock",
  lowPriceInCents: 3000,
  priceCurrency: "USD",
  location: newYork,
  ...more,
});

async function visitList(
  answer: List | string,
  searchParams: Record<string, string | undefined>,
) {
  const asked = backendAnswers({
    Concerts: typeof answer === "string" ? answer : { musicEvents: answer },
  });
  const page = await FrontPage({ searchParams: Promise.resolve(searchParams) });
  return { ...shown(page), asked };
}

const shapes = (drawing: string | undefined) =>
  drawing?.replace(/ class="[^"]*"/, "");

/** One concert in the list. The search is there because the plain list is remembered. */
const visitRow = async (more: Partial<Listed> = {}) => {
  const page = await visitList(
    { musicEvents: [listed(more)], nextCursor: null },
    { search: "a" },
  );
  return { ...page, row: page.rows[0] };
};

describe("the list of concerts", () => {
  it.each([
    ["USD", 3000, "US$30.00"],
    ["EUR", 2750, "€27.50"],
    ["GBP", 4500, "£45.00"],
  ])(
    "shows the date of the venue, the city and the lowest price in %s",
    async (priceCurrency, lowPriceInCents, price) => {
      const { row } = await visitRow({ priceCurrency, lowPriceInCents });
      expect(row).toBe(
        `Vantablack Disco ${lateInNewYork.day} Bowery Ballroom, New York From ${price}`,
      );
    },
  );

  it.each([
    [{ availability: "soldOut" }, "Sold out"],
    [{ availability: "limitedAvailability" }, "Few left"],
    [{ eventStatus: "cancelled" }, "Cancelled"],
    [{ eventStatus: "rescheduled" }, "New date"],
  ] as const)("with %o says %s", async (more, label) => {
    const { row } = await visitRow(more);
    expect(row).toContain(`New York From US$30.00 ${label}`);
    expect(row).toContain(lateInNewYork.day);
  });

  it("says that a concert is postponed, without its old date", async () => {
    const { row } = await visitRow({ eventStatus: "postponed" });
    expect(row).toContain("New date to come");
    expect(row).toContain("Postponed");
    expect(row).not.toContain("July");
  });

  it("gives a concert the same drawing as on its page, which a screen reader skips", async () => {
    const id = newId();
    const page = await visitConcert({ id });
    const list = await visitRow({ id });
    const other = await visitRow({ id: newId() });
    // The first one belongs to the search.
    expect(list.drawings).toHaveLength(2);
    expect(shapes(list.drawings[1])).toBe(shapes(page.drawings[0]));
    expect(shapes(list.drawings[1])).not.toBe(shapes(other.drawings[1]));
    expect(list.drawings[1]).toContain('aria-hidden="true"');
    expect(list.html + page.html).not.toContain("<img");
  });

  it("asks for what someone typed, and keeps it on the way to later results", async () => {
    const search = `100% "live_' <b> & #1`;
    const { asked, link, html } = await visitList(
      { musicEvents: [listed()], nextCursor: "next/1" },
      { search },
    );
    expect(asked[0]!.variables).toEqual({ search });
    expect(html).toContain('value="100% &quot;live_&#x27; &lt;b&gt; &amp; #1"');
    const later = new URL(link("Later concerts")!, "http://web");
    expect(Object.fromEntries(later.searchParams)).toEqual({
      search,
      after: "next/1",
    });
  });

  it("asks for the later page of an address, and leads back to the start", async () => {
    const { asked, link } = await visitList(
      { musicEvents: [listed()], nextCursor: null },
      { after: "next" },
    );
    expect(asked[0]!.variables).toEqual({ after: "next" });
    expect(link("Later concerts")).toBeUndefined();
    expect(link("All concerts")).toBe("/");
  });

  it.each([
    [
      "a search that finds nothing",
      { musicEvents: [], nextCursor: null },
      { search: "<b>xyzzy" },
      "No concerts found for '<b>xyzzy'. Check the spelling, or search for a city.",
    ],
    [
      "a search of 101 characters",
      { musicEvents: [], nextCursor: null },
      { search: "a".repeat(101) },
      "That search is too long. Try fewer words.",
    ],
    [
      "a damaged link",
      "invalidInput",
      { after: "abc" },
      "We can't read this address.",
    ],
  ])("says what to do after %s", async (_what, answer, address, words) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const page = await visitList(answer, address);
    expect(page.words).toContain(words);
    expect(page.link("All concerts")).toBe("/");
  });
});
