import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmailNotFound from "../app/inbox/[id]/not-found.tsx";
import EmailPage from "../app/inbox/[id]/page.tsx";
import InboxPage from "../app/inbox/page.tsx";
import OrderNotFound from "../app/orders/[id]/not-found.tsx";
import OrderPage from "../app/orders/[id]/page.tsx";
import OrdersPage from "../app/orders/page.tsx";
import { isName, nameOf } from "../lib/email-address.ts";
import type { Order, OrderPage as List } from "../lib/orders.ts";
import { backendAnswers, shown } from "./visit.ts";

/** The cookies that came with the visit. */
const cookies = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookies.has(name) ? { value: cookies.get(name) } : undefined,
  }),
}));
// Next.js gives these only to a page that it shows itself.
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
}));
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));
vi.mock("../app/keep-fresh.tsx", () => ({
  KeepFresh: ({ everySeconds = 20 }: { everySeconds?: number }) =>
    createElement("i", { "data-fresh": everySeconds }),
}));

beforeEach(() => {
  cookies.clear();
  cookies.set("session", "my-token");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** How many seconds a page waits before it asks again, if it does. */
const freshEvery = (html: string) => /data-fresh="(\d+)"/.exec(html)?.[1];

const id = "ord_1234567890000000800000000000abcd";
const order = (more: Partial<Order> = {}): Order => ({
  id,
  orderStatus: "paymentDue",
  expires: "2027-07-10T18:14:00Z",
  isLate: false,
  totalInCents: 17_000,
  priceCurrency: "EUR",
  musicEvent: { id: "con_1", name: "Juniper & the Tides" },
  orderedItem: [
    { name: "Balcony seat", orderQuantity: 2, priceInCents: 5500, tickets: [] },
    { name: "Standing", orderQuantity: 1, priceInCents: 6000, tickets: [] },
  ],
  payment: null,
  confirmation: null,
  ...more,
});

const props = { params: Promise.resolve({ id }) };

async function visitOrder(more: Partial<Order> = {}) {
  backendAnswers({ Order: { order: order(more) } });
  return shown(await OrderPage(props));
}

const letGo = "Let these tickets go";
const refund = {
  refundStatus: "complete",
  amountInCents: 17_000,
  priceCurrency: "EUR",
} as const;

describe("the page of an order", () => {
  it("shows what is held, until when, and the total", async () => {
    const { words, rows, buttons, html } = await visitOrder();
    expect(words).toContain("Held, not paid yet");
    // Without scripts it is in UTC. The browser makes it the visitor's own time.
    expect(words).toContain(
      "Your tickets are held until 18:14 UTC . Pay to keep them.",
    );
    expect(html).toContain('<time dateTime="2027-07-10T18:14:00Z">');
    expect(rows).toEqual(["2 × Balcony seat €110.00", "1 × Standing €60.00"]);
    expect(words).toContain("Total €170.00");
    expect(buttons).toEqual(["Pay €170.00", letGo]);
    expect(freshEvery(html)).toBe("20");
  });

  it("suggests a made-up address, and names the two to try", async () => {
    const { html, words } = await visitOrder();
    expect(html).toContain('value="guest-abcd"');
    expect(words).toContain(
      "Try bounce@example.com for an email that can't be delivered, or slow@example.com for one that takes a minute.",
    );
  });

  it("says that the time is up while the tickets are still held, and can let them go", async () => {
    const { words, buttons } = await visitOrder({ isLate: true });
    expect(words).toContain(
      "Your time is up. These tickets can go back on sale at any moment.",
    );
    expect(buttons).toContain(letGo);
  });

  it("says that a payment was declined, and can try again", async () => {
    const { words, buttons } = await visitOrder({
      payment: { paymentStatus: "declined", refund: null },
    });
    expect(words).toContain(
      "Your payment didn't go through. You haven't been charged. Try again.",
    );
    expect(buttons).toContain("Pay €170.00");
  });

  it("has nothing to press while a payment is checked, and asks again soon", async () => {
    const { words, buttons, html } = await visitOrder({
      payment: { paymentStatus: "open", refund: null },
    });
    expect(words).toContain("We're checking your payment.");
    expect(buttons).toEqual([]);
    expect(freshEvery(html)).toBe("5");
  });

  it.each([
    [
      "nobody paid",
      null,
      "Your tickets are back on sale, because they weren't paid in time.",
    ],
    [
      "a payment is still open",
      { paymentStatus: "open", refund: null },
      "We're still checking your payment. If you were charged, you get the full amount back.",
    ],
    [
      "the payment came too late",
      { paymentStatus: "complete", refund },
      "Your payment came too late. You get the full amount back.",
    ],
  ] as const)("says why it expired when %s", async (_why, payment, news) => {
    const { words, buttons } = await visitOrder({
      orderStatus: "expired",
      payment,
    });
    expect(words).toContain(news);
    expect(buttons).toEqual([]);
    expect(words.includes("Refund of €170.00 Sent back")).toBe(
      payment?.paymentStatus === "complete",
    );
  });

  it("says that the tickets are let go", async () => {
    const { words, buttons } = await visitOrder({ orderStatus: "cancelled" });
    expect(words).toContain("You let these tickets go.");
    expect(buttons).toEqual([]);
  });

  it("isn't there for someone else, or for a wrong address", async () => {
    const asked = backendAnswers({ Order: { order: null } });
    await expect(OrderPage(props)).rejects.toThrow(/404/);
    expect(asked[0]!.headers.get("authorization")).toBe("Bearer my-token");
    expect(shown(OrderNotFound()).words).toContain("We can't find this order.");
  });

  it("isn't there without a session, or when the session is over", async () => {
    const asked = backendAnswers({ Order: "unauthenticated" });
    await expect(OrderPage(props)).rejects.toThrow(/404/);
    cookies.clear();
    await expect(OrderPage(props)).rejects.toThrow(/404/);
    expect(asked).toHaveLength(1);
  });
});

const paid = {
  orderStatus: "paid",
  orderedItem: [
    {
      name: "Balcony seat",
      orderQuantity: 2,
      priceInCents: 5500,
      tickets: [
        { id: "tic_1", position: 1 },
        { id: "tic_2", position: 2 },
      ],
    },
  ],
} satisfies Partial<Order>;

const visitPaid = (
  messageStatus: NonNullable<Order["confirmation"]>["messageStatus"],
  isResendable: boolean,
) =>
  visitOrder({
    ...paid,
    confirmation: {
      messageStatus,
      isResendable,
      toRecipient: "ana@example.com",
    },
  });

describe("the confirmation of a paid order", () => {
  it.each(["queued", "sending", "sent"] as const)(
    "is on its way when it is %s, and the page asks again soon",
    async (status) => {
      const { words, html, buttons } = await visitPaid(status, false);
      expect(words).toContain(
        "We're sending your confirmation to ana@example.com.",
      );
      expect(freshEvery(html)).toBe("5");
      expect(buttons).toEqual([]);
    },
  );

  it.each([
    ["delivered", false, "Your confirmation is in the demo inbox."],
    [
      "bounced",
      true,
      "We couldn't deliver your confirmation to ana@example.com. Correct the address and send it again.",
    ],
    ["failed", true, "We couldn't send your confirmation. Send it again."],
    [
      "bounced",
      false,
      "We couldn't deliver your confirmation. You can always find your tickets here.",
    ],
  ] as const)(
    "that is %s, and can be sent again: %s",
    async (status, isResendable, news) => {
      const { words, rows, buttons, html } = await visitPaid(
        status,
        isResendable,
      );
      expect(words).toContain(news);
      expect(buttons).toEqual(isResendable ? ["Send again"] : []);
      expect(html.includes('value="ana"')).toBe(isResendable);
      expect(freshEvery(html)).toBeUndefined();
      // The tickets never depend on the email.
      expect(rows).toContain("Balcony seat 1 of 2");
      expect(rows).toContain("Balcony seat 2 of 2");
    },
  );
});

describe("an order that someone opens with the link", () => {
  beforeEach(() => {
    cookies.set("link", "a-code");
  });

  it("can only be looked at", async () => {
    const {
      payment: _payment,
      confirmation: _confirmation,
      ...rest
    } = order(paid);
    const asked = backendAnswers({
      Order: { order: null },
      LinkedOrder: { linkedOrder: { ...rest, refund } },
    });
    const { rows, words, buttons } = shown(await OrderPage(props));
    expect(asked.at(-1)!.headers.get("x-link-code")).toBe("a-code");
    expect(words).toContain("Here you can only look at it.");
    expect(rows).toContain("Balcony seat 1 of 2");
    expect(rows).toContain("Refund of €170.00 Sent back");
    expect(words).not.toContain("@example.com");
    expect(buttons).toEqual([]);
  });

  it("says the same about every link that doesn't work", async () => {
    backendAnswers({
      Order: { order: null },
      LinkedOrder: { linkedOrder: null },
    });
    expect(shown(await OrderPage(props)).words).toContain(
      "This link doesn't work any more. Open your order in the browser you ordered with, or use the newest email.",
    );
  });

  it("is the normal page for the guest who bought the tickets", async () => {
    const { words, buttons } = await visitOrder();
    expect(words).not.toContain("only look at it");
    expect(buttons).toContain(letGo);
  });
});

type Listed = List["orders"][number];
const listed = (number: number, more: Partial<Listed> = {}): Listed => ({
  id: `ord_${number}`,
  orderStatus: "paymentDue",
  ticketCount: 2,
  totalInCents: 11_000,
  priceCurrency: "EUR",
  payment: null,
  musicEvent: {
    id: "con_1",
    name: "Juniper & the Tides",
    eventStatus: "scheduled",
    // Already Sunday in Auckland, where these tests run.
    startDate: "2027-07-10T18:00:00Z",
    location: { timeZone: "Europe/Amsterdam" },
  },
  ...more,
});

async function visitOrders(
  orders: Listed[],
  { nextCursor = null as string | null, after = "" } = {},
) {
  const asked = backendAnswers({ Orders: { orders: { orders, nextCursor } } });
  const searchParams = Promise.resolve(after ? { after } : {});
  return { ...shown(await OrdersPage({ searchParams })), asked };
}

const wordsOfOrders = async () =>
  shown(await OrdersPage({ searchParams: Promise.resolve({}) })).words;

describe("my orders", () => {
  const open = { paymentStatus: "open" } as const;
  it.each([
    [{}, "Held, not paid yet"],
    [{ payment: open }, "Checking your payment"],
    [{ orderStatus: "paid" }, "Paid"],
    [{ orderStatus: "expired" }, "Expired"],
    [{ orderStatus: "cancelled" }, "Let go"],
  ] as const)("with %o says %s", async (more, label) => {
    const { rows } = await visitOrders([listed(1, more)]);
    expect(rows).toEqual([`2 tickets ${label} €110.00`]);
  });

  it("keeps the orders for one concert together, with a total", async () => {
    const { html, words, rows, link } = await visitOrders([
      listed(2, { ticketCount: 1, totalInCents: 5500 }),
      listed(1, { orderStatus: "paid" }),
    ]);
    expect(html.match(/<article/g)).toHaveLength(1);
    expect(words).toContain(
      "Juniper & the Tides Saturday 10 July 2027 2 tickets paid, 1 ticket held",
    );
    expect(rows).toHaveLength(2);
    expect(link("2 tickets Paid €110.00")).toBe("/orders/ord_1");
  });

  it("leads to older orders, and gives no total that could miss one", async () => {
    const orders = [listed(2), listed(1, { orderStatus: "paid" })];
    const first = await visitOrders(orders, { nextCursor: "older" });
    expect(first.link("Older orders")).toBe("/orders?after=older");
    expect(first.words).not.toContain("tickets paid");
    const last = await visitOrders(orders, { after: "older" });
    expect(last.asked[0]!.variables).toEqual({ after: "older" });
    expect(last.link("Older orders")).toBeUndefined();
    expect(last.words).not.toContain("tickets paid");
  });

  it("are none without a session, and when the session is over", async () => {
    const none = "You have no orders.";
    const asked = backendAnswers({ Orders: "unauthenticated" });
    expect(await wordsOfOrders()).toContain(none);
    cookies.clear();
    expect(await wordsOfOrders()).toContain(none);
    expect(asked).toHaveLength(1);
  });
});

describe("the demo inbox", () => {
  const subject = "Your tickets for Juniper & the Tides";
  const email = {
    id: "msg_1",
    subject,
    dateReceived: "2027-07-10T18:14:00Z",
  };

  it("says what it is and gives a tip, also when it is empty", async () => {
    backendAnswers({ Messages: { messages: [] } });
    const { words } = shown(await InboxPage());
    expect(words).toContain(
      "This is a demo inbox. Nothing is sent to a real address.",
    );
    expect(words).toContain(
      "copy the link in an email and open it in a private window",
    );
    expect(words).toContain(
      "No emails yet. You get one after you pay for tickets.",
    );
  });

  it("leads to each email, and says when it came", async () => {
    backendAnswers({ Messages: { messages: [email] } });
    const { rows, link } = shown(await InboxPage());
    expect(rows).toEqual([`${subject} Saturday 10 July 2027, 18:14 UTC`]);
    expect(link(subject)).toBe("/inbox/msg_1");
  });

  it("shows an email with its address and its moment", async () => {
    const message = {
      ...email,
      toRecipient: "ana@example.com",
      html: "<p>Hi</p>",
      text: "Hi",
    };
    backendAnswers({ Message: { message } });
    const { words, html } = shown(await EmailPage(props));
    expect(words).toContain(
      `${subject} To ana@example.com, Saturday 10 July 2027, 18:14 UTC`,
    );
    // No script of an email runs, and it can't reach our page.
    expect(html).toContain(
      'srcDoc="&lt;p&gt;Hi&lt;/p&gt;" sandbox="allow-popups allow-popups-to-escape-sandbox"',
    );
  });

  it("has no email of someone else", async () => {
    backendAnswers({ Message: { message: null } });
    await expect(EmailPage(props)).rejects.toThrow(/404/);
    expect(shown(EmailNotFound()).words).toContain("We can't find this email.");
  });

  it("is empty for someone without a session", async () => {
    cookies.clear();
    const asked = backendAnswers({});
    expect(shown(await InboxPage()).words).toContain("No emails yet.");
    await expect(EmailPage(props)).rejects.toThrow(/404/);
    expect(asked).toEqual([]);
  });
});

it.each([
  ["ana", true],
  ["ana@example.com", true],
  ["Ana.B+1_x-y@EXAMPLE.com", true],
  ["ana@gmail.com", false],
  ["two words", false],
  ["", false],
  ["a".repeat(65), false],
])("takes only made-up addresses, such as %j: %s", (typed, isFine) => {
  expect(isName(nameOf(typed))).toBe(isFine);
});
