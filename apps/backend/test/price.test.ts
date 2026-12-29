// What one ticket costs (RFC-007, section 8).
import { describe, expect, it } from "vitest";
import {
  discountOn,
  feeOn,
  type Promotion,
} from "../src/modules/billing/price.ts";

const rate = { feeBasisPoints: 400, feeInCents: 99 };
const off = (kind: "percentage" | "amount", value: number): Promotion => ({
  name: `${kind} ${value}`,
  kind,
  value,
  priceCurrency: kind === "amount" ? "EUR" : null,
});
const fee = (net: number, promotions: Promotion[] = [], currency = "EUR") =>
  feeOn(net, rate, currency, promotions).feeInCents;

describe("our fee", () => {
  it("is a share, rounded half up, and a fixed part", () => {
    expect(fee(4000)).toBe(259);
    expect(fee(3600)).toBe(243);
    // 4% of 1012 is 40.48, and of 1013 it is 40.52.
    expect([fee(1012), fee(1013)]).toEqual([139, 140]);
    expect(feeOn(1250, rate, "EUR", []).feeInCents).toBe(149);
  });

  it("is nothing on a ticket that costs the organiser nothing", () => {
    expect(fee(0)).toBe(0);
  });

  it("is lowered by the one promotion that lowers it most", () => {
    const both = [off("amount", 100), off("percentage", 50)];
    // 259 less 100 is 159, and half of 259 is 130.
    expect(feeOn(4000, rate, "EUR", both)).toEqual({
      feeInCents: 130,
      promotionName: "percentage 50",
    });
    expect(fee(4000, [off("amount", 1000)])).toBe(0);
    expect(fee(4000, [off("percentage", 100)])).toBe(0);
  });

  it("isn't lowered by an amount in another currency", () => {
    expect(fee(4000, [off("amount", 100)], "GBP")).toBe(259);
    expect(fee(4000, [off("percentage", 100)], "GBP")).toBe(0);
  });
});

describe("a discount code", () => {
  it("never brings a price below 1.00", () => {
    const percentage = { kind: "percentage" as const, value: 90 };
    const amount = { kind: "amount" as const, value: 500 };
    expect(discountOn(4000, { kind: "percentage", value: 10 })).toBe(400);
    expect(discountOn(500, percentage)).toBe(400);
    expect(discountOn(300, amount)).toBe(200);
    expect(discountOn(50, amount)).toBe(0);
  });
});
