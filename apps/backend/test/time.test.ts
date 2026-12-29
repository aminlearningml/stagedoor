import { describe, expect, it } from "vitest";
import { dayAt, momentAt, nextClockChange } from "../src/time.ts";

const zone = "Europe/Amsterdam";

describe("a time at a venue", () => {
  it("is another moment before and after the clock changes", () => {
    expect(momentAt(zone, "2027-03-27", "20:30").toISOString()).toBe(
      "2027-03-27T19:30:00.000Z",
    );
    expect(momentAt(zone, "2027-03-28", "20:30").toISOString()).toBe(
      "2027-03-28T18:30:00.000Z",
    );
  });

  it.each([
    ["doesn't exist", "2027-03-28"],
    ["happens twice", "2027-10-31"],
  ])("is refused when it %s", (_what, day) => {
    expect(() => momentAt(zone, day, "02:30")).toThrow(RangeError);
  });

  it("is on the venue's day, not on that of the computer", () => {
    const lateInTheEvening = new Date("2027-07-10T22:30:00Z");
    expect(dayAt(zone, lateInTheEvening)).toBe("2027-07-11");
    expect(dayAt("America/New_York", lateInTheEvening, 2)).toBe("2027-07-12");
  });

  it("knows the next day on which the clock changes", () => {
    expect(nextClockChange(zone, new Date("2027-01-01T00:00:00Z"))).toBe(
      "2027-03-28",
    );
  });
});
