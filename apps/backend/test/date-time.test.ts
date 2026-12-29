import { describe, expect, it } from "vitest";
import { readMoment } from "../src/date-time.ts";

describe("a moment that comes in", () => {
  it("is read in UTC, to the millisecond", () => {
    for (const [text, expected] of [
      ["2027-07-10T18:00:00Z", "2027-07-10T18:00:00.000Z"],
      ["2028-02-29T23:59:59.5Z", "2028-02-29T23:59:59.500Z"],
      ["2027-07-10T18:00:00.123456Z", "2027-07-10T18:00:00.123Z"],
    ] as const)
      expect(readMoment(text)?.toISOString()).toBe(expected);
  });

  it("is refused without UTC, or when it doesn't exist", () => {
    for (const text of [
      "2027-07-10T18:00:00",
      "2027-07-10T18:00:00+02:00",
      "2027-07-10",
      "2027-02-30T18:00:00Z",
      "2027-07-10T24:00:00Z",
      "2027-07-10T18:60:00Z",
      "0000-01-01T00:00:00Z",
      "+012027-07-10T18:00:00Z",
      "",
    ])
      expect(readMoment(text), text).toBeUndefined();
  });
});
