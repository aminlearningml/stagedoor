import { GraphQLError } from "graphql";
import { describe, expect, it } from "vitest";
import {
  checkMusicEvent,
  isReady,
  offerNames,
} from "../src/modules/catalog/music-event-rules.ts";

const now = new Date("2027-01-01T12:00:00Z");
const start = new Date("2027-06-01T18:00:00Z");
const hours = (count: number, from = start) =>
  new Date(from.getTime() + count * 3_600_000);
const justAfter = (moment: Date) => new Date(moment.getTime() + 1);
const justBefore = (moment: Date) => new Date(moment.getTime() - 1);

type Input = Parameters<typeof checkMusicEvent>[0];

const offer = {
  name: "Standing",
  priceInCents: 2500,
  capacity: 50,
  validFrom: now,
  validThrough: null,
};
const good: Input = {
  performerIds: ["a"],
  placeId: "hall",
  startDate: start,
  capacity: 100,
  offers: [offer],
};

/** The field that is refused, or null when everything is right. */
function refused(change: Partial<Input>, places = 500): string | null {
  const input = { ...good, ...change };
  try {
    checkMusicEvent(input, {
      now,
      performersExist: input.performerIds.map((id) => id !== "unknown"),
      place:
        input.placeId === "hall"
          ? { maximumAttendeeCapacity: places }
          : undefined,
    });
    return null;
  } catch (error) {
    if (!(error instanceof GraphQLError)) throw error;
    expect(error.extensions["code"]).toBe("invalidInput");
    return error.extensions["field"] as string;
  }
}
const withOffer = (change: Partial<typeof offer> | object) => ({
  offers: [{ ...offer, ...change }],
});
const offersOf = (count: number) => ({
  offers: offerNames.slice(0, count).map((name) => ({ ...offer, name })),
});

describe("what an organiser fills in", () => {
  it("is accepted just inside each limit", () => {
    for (const [change, places] of [
      [{ performerIds: ["a", "b", "c", "d", "e"] }],
      [{ startDate: justAfter(now), offers: [] }],
      [{ startDate: new Date("2029-01-01T12:00:00Z") }],
      [{ doorTime: start }],
      [{ doorTime: hours(-12) }],
      [{ endDate: justAfter(start) }],
      [{ endDate: hours(24) }],
      [{ capacity: 1, offers: [] }],
      [{ capacity: 500 }],
      [{ capacity: 100_000 }, 200_000],
      [{ offers: [] }],
      [offersOf(5)],
      [withOffer({ priceInCents: 100 })],
      [withOffer({ priceInCents: 100_000 })],
      [withOffer({ capacity: 1 })],
      [withOffer({ capacity: 100 })],
      [withOffer({ validFrom: justBefore(start) })],
      [withOffer({ validThrough: justAfter(now) })],
      [withOffer({ validThrough: start })],
    ] as [Partial<Input>, number?][])
      expect(refused(change, places), JSON.stringify(change)).toBeNull();
    for (const name of offerNames)
      expect(refused(withOffer({ name }))).toBeNull();
  });

  it("is refused just outside each limit, with the name of the field", () => {
    for (const [field, change, places] of [
      ["performerIds", { performerIds: [] }],
      ["performerIds", { performerIds: ["a", "b", "c", "d", "e", "f"] }],
      ["performerIds.1", { performerIds: ["a", "unknown"] }],
      ["performerIds.2", { performerIds: ["a", "b", "a"] }],
      ["placeId", { placeId: "nowhere" }],
      ["doorTime", { doorTime: justAfter(start) }],
      ["doorTime", { doorTime: justBefore(hours(-12)) }],
      ["startDate", { startDate: now }],
      ["startDate", { startDate: new Date("2029-01-01T12:00:00.001Z") }],
      ["endDate", { endDate: start }],
      ["endDate", { endDate: justAfter(hours(24)) }],
      ["capacity", { capacity: 0 }],
      ["capacity", { capacity: 501 }],
      ["capacity", { capacity: 100_001 }, 200_000],
      ["offers", offersOf(6)],
      ["offers.0.name", withOffer({ name: "Free beer" })],
      ["offers.1.name", { offers: [offer, offer] }],
      ["offers.0.priceInCents", withOffer({ priceInCents: 99 })],
      ["offers.0.priceInCents", withOffer({ priceInCents: 100_001 })],
      ["offers.0.capacity", withOffer({ capacity: 0 })],
      ["offers.0.capacity", withOffer({ capacity: 101 })],
      ["offers.0.validFrom", withOffer({ validFrom: start })],
      ["offers.0.validThrough", withOffer({ validThrough: now })],
      ["offers.0.validThrough", withOffer({ validThrough: justAfter(start) })],
    ] as [string, Partial<Input>, number?][])
      expect(refused(change, places), JSON.stringify(change)).toBe(field);
  });

  it("is refused for its first mistake, in the order of the input", () => {
    const wrongOffer = { ...offer, name: "x", priceInCents: 0, capacity: 0 };
    const allWrong = {
      performerIds: [],
      placeId: "nowhere",
      startDate: now,
      capacity: 0,
      offers: [wrongOffer],
    };
    expect(refused(allWrong)).toBe("performerIds");
    expect(refused({ ...allWrong, performerIds: ["a"] })).toBe("placeId");
    expect(refused({ offers: [offer, wrongOffer] })).toBe("offers.1.name");
  });
});

describe("a draft", () => {
  it("is ready while a ticket type can still be sold before the start", () => {
    const event = { startDate: start };
    const open = { validThrough: null };
    const ended = { validThrough: now };
    expect(isReady(event, [ended, open], now)).toBe(true);
    expect(isReady(event, [{ validThrough: justAfter(now) }], now)).toBe(true);
    expect(isReady(event, [ended], now)).toBe(false);
    expect(isReady(event, [], now)).toBe(false);
    expect(isReady({ startDate: now }, [open], now)).toBe(false);
  });
});
