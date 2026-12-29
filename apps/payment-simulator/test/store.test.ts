import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { openStore, type Payment } from "../src/store.ts";

vi.mock("node:fs", { spy: true });

const payment = (id: string): Payment => ({
  kind: "payment",
  id,
  status: "paid",
  amountInCents: 5000,
  priceCurrency: "EUR",
});

it("forgets a payment that didn't fit on the disk, and keeps the next one", () => {
  const folder = fs.mkdtempSync(join(tmpdir(), "payments-"));
  const file = join(folder, "payments");
  const store = openStore(file);
  store.save(payment("pay_1"));
  vi.mocked(fs.writeFileSync).mockImplementationOnce((opened) => {
    fs.writeSync(opened as number, '{"kind":"pay');
    throw new Error("no space left");
  });
  expect(() => store.save(payment("pay_2"))).toThrow("no space left");
  expect(store.payment("pay_2")).toBeUndefined();
  store.save(payment("pay_3"));
  store.close();

  const reopened = openStore(file);
  expect(
    ["pay_1", "pay_2", "pay_3"].map((id) => reopened.payment(id)?.status),
  ).toEqual(["paid", undefined, "paid"]);
  reopened.close();
  fs.rmSync(folder, { recursive: true });
});
