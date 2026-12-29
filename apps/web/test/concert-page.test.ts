import { afterEach, describe, expect, it, vi } from "vitest";
import { concertNews, offerLabel } from "../lib/concert-words.ts";
import { findConcert, type Concert } from "../lib/concert.ts";
import { wordsIn } from "../lib/texts/index.ts";

const t = wordsIn("en");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const answer = () =>
  Promise.resolve(Response.json({ data: { musicEvent: { name: "Night" } } }));

/** A backend that answers, and an ID that nothing has asked for yet. */
function backend(lastDigit: number) {
  vi.stubEnv("BACKEND_URL", "http://backend");
  return {
    id: `con_0189000000007000800000000000000${lastDigit}`,
    fetch: vi.spyOn(globalThis, "fetch").mockImplementation(answer),
  };
}

describe("the time of the venue", () => {
  // These tests run in Auckland, where each of these moments is already a day later.
  it.each([
    ["America/New_York", "2027-07-11T02:30:00Z", "Saturday 10 July 2027"],
    ["Europe/London", "2027-07-10T19:00:00Z", "Saturday 10 July 2027"],
    ["Europe/Amsterdam", "2027-07-10T18:00:00Z", "Saturday 10 July 2027"],
  ])("decides the day of a concert in %s", (timeZone, moment, day) => {
    expect(t.day(moment, timeZone)).toBe(day);
  });

  it("decides the day on which a sale starts", () => {
    const offer = {
      availability: "onSaleLater",
      validFrom: "2027-07-10T18:00:00Z",
    } as Concert["offers"][number];
    expect(offerLabel(t, offer, "Europe/Amsterdam")?.words).toBe(
      "On sale from Saturday 10 July 2027",
    );
  });

  it.each([
    ["before the clock goes forward", "2027-03-27T19:00:00Z"],
    ["after the clock goes forward", "2027-03-28T18:00:00Z"],
    ["before the clock goes back", "2027-10-30T18:00:00Z"],
    ["after the clock goes back", "2027-10-31T19:00:00Z"],
  ])("gives the right hour %s", (_when, moment) => {
    expect(t.time(moment, "Europe/Amsterdam")).toBe("20:00");
  });
});

const started = (eventStatus: string) =>
  ({ eventStatus, hasStarted: true }) as Concert;

describe("a concert that has started or is over", () => {
  it.each(["scheduled", "rescheduled"])("says so when it is %s", (status) => {
    expect(concertNews(t, started(status))?.words).toMatch(/started|over/);
  });

  it("still says that it was cancelled", () => {
    expect(concertNews(t, started("cancelled"))?.words).toBe("Cancelled");
  });
});

describe("the answer about a concert", () => {
  it("is kept for 10 seconds and no longer", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01") });
    // The memory takes its clock when it is made, so it is made after the fake one.
    vi.resetModules();
    const fresh = await import("../lib/concert.ts");
    const { id, fetch } = backend(1);
    await fresh.findConcert(id);
    vi.advanceTimersByTime(9_999);
    await fresh.findConcert(id);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await fresh.findConcert(id);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("is asked once when visitors arrive at the same time", async () => {
    const { id, fetch } = backend(2);
    await Promise.all([findConcert(id), findConcert(id)]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("is asked again right away after the backend didn't answer", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { id, fetch } = backend(3);
    fetch.mockRejectedValueOnce(new Error("connection refused"));
    await expect(findConcert(id)).rejects.toThrow();
    await expect(findConcert(id)).resolves.toMatchObject({ name: "Night" });
  });
});
