import { expect, it } from "vitest";
import { wordsIn } from "../lib/texts/index.ts";
import { concertTotal, groupByConcert } from "../lib/order-groups.ts";
import type { OrderPage } from "../lib/orders.ts";

type ListedOrder = OrderPage["orders"][number];

const order = (
  id: string,
  concert: string,
  orderStatus: ListedOrder["orderStatus"],
  ticketCount = 1,
) =>
  ({
    id,
    orderStatus,
    ticketCount,
    musicEvent: { id: concert },
  }) as ListedOrder;

it("puts the orders of a concert together, and those that ended last", () => {
  const groups = groupByConcert([
    order("5", "b", "expired"),
    order("4", "a", "paymentDue"),
    order("3", "b", "paid"),
    order("2", "a", "paid"),
    order("1", "b", "cancelled"),
  ]);
  expect(groups.map((group) => group.map(({ id }) => id))).toEqual([
    ["3", "5", "1"],
    ["4", "2"],
  ]);
});

it("counts only tickets that are paid or held, and only over several orders", () => {
  const paid = order("1", "a", "paid", 2);
  const ended = order("2", "a", "expired", 7);
  expect(concertTotal(wordsIn("en"), [paid, ended])).toBeUndefined();
  expect(
    concertTotal(wordsIn("en"), [paid, order("3", "a", "paid", 3), ended]),
  ).toBe("5 tickets paid");
  expect(
    concertTotal(wordsIn("en"), [order("4", "a", "paymentDue"), paid, ended]),
  ).toBe("2 tickets paid, 1 ticket held");
});
