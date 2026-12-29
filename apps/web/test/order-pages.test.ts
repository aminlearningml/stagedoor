import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmailNotFound from "../app/inbox/[id]/not-found.tsx";
import EmailPage from "../app/inbox/[id]/page.tsx";
import InboxPage from "../app/inbox/page.tsx";
import OrderNotFound from "../app/orders/[id]/not-found.tsx";
import ReturnPage from "../app/orders/[id]/return/page.tsx";
import { refusedWords } from "../app/orders/[id]/return/return-form.tsx";
import OrderPage from "../app/orders/[id]/page.tsx";
import SharePage from "../app/orders/[id]/share/page.tsx";
import { stillOpen } from "../app/orders/[id]/share/share-ticket.tsx";
import OrdersPage from "../app/orders/page.tsx";
import { isName, nameOf } from "../lib/email-address.ts";
import { wordsIn } from "../lib/texts/index.ts";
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
type Line = Order["orderedItem"][number];
const line = (
  name: string,
  orderQuantity: number,
  originalPriceInCents: number,
  more: Partial<Line> = {},
): Line => ({
  name,
  orderQuantity,
  originalPriceInCents,
  discountInCents: 0,
  feeInCents: 0,
  seats: [],
  tickets: [],
  ...more,
});
const ticket = (
  number: number,
  more: Partial<Line["tickets"][number]> = {},
): Line["tickets"][number] => ({
  id: `tic_${number}`,
  position: number,
  ticketStatus: "valid",
  isShareable: false,
  invitation: null,
  seat: null,
  ...more,
});

const order = (more: Partial<Order> = {}): Order => ({
  id,
  orderStatus: "paymentDue",
  expires: "2027-07-10T18:14:00Z",
  isLate: false,
  totalInCents: 17_000,
  priceCurrency: "EUR",
  musicEvent: {
    id: "con_1",
    name: "Juniper & the Tides",
    eventStatus: "scheduled",
    startDate: "2027-07-10T18:00:00Z",
    location: {
      name: "AFAS Live",
      addressLocality: "Amsterdam",
      timeZone: "Europe/Amsterdam",
    },
    organizer: { name: "Night Owls" },
  },
  orderedItem: [line("Balcony seat", 2, 5500), line("Standing", 1, 6000)],
  discountCode: null,
  lastChange: null,
  refundOption: "none",
  refundRequests: [],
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
  id: "ref_1",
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
      payment: { paymentStatus: "declined", refunds: [] },
    });
    expect(words).toContain(
      "Your payment didn't go through. You haven't been charged. Try again.",
    );
    expect(buttons).toContain("Pay €170.00");
  });

  it("has nothing to press while a payment is checked, and asks again soon", async () => {
    const { words, buttons, html } = await visitOrder({
      payment: { paymentStatus: "open", refunds: [] },
    });
    expect(words).toContain("We're checking your payment.");
    expect(buttons).toEqual([]);
    expect(freshEvery(html)).toBe("5");
  });

  it.each<[string, Order["payment"], string]>([
    [
      "nobody paid",
      null,
      "Your tickets are back on sale, because they weren't paid in time.",
    ],
    [
      "a payment is still open",
      { paymentStatus: "open", refunds: [] },
      "We're still checking your payment. If you were charged, you get the full amount back.",
    ],
    [
      "the payment came too late",
      { paymentStatus: "complete", refunds: [refund] },
      "Your payment came too late. You get the full amount back.",
    ],
  ])("says why it expired when %s", async (_why, payment, news) => {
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
    expect(shown(await OrderNotFound()).words).toContain(
      "We can't find this order.",
    );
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
    line("Balcony seat", 2, 5500, { tickets: [ticket(1), ticket(2)] }),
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

describe("what an order costs", () => {
  it("shows the seats, the discount with its code, and our fee", async () => {
    const seats = [12, 11].map((seatNumber) => ({ rowName: "B", seatNumber }));
    const { rows, words } = await visitOrder({
      totalInCents: 8622,
      discountCode: "SPRING10",
      orderedItem: [
        line("Balcony", 2, 4500, {
          discountInCents: 450,
          feeInCents: 261,
          seats,
        }),
      ],
    });
    expect(rows).toEqual([
      "2 × Balcony Row B, seats 11 and 12 €90.00",
      "SPRING10 -€9.00",
      "Fee €5.22",
    ]);
    expect(words).toContain("Total €86.22");
  });
});

describe("a concert that changed after the order", () => {
  const lastChange = {
    kind: "rescheduled",
    previousStartDate: "2027-07-03T18:00:00Z",
    previousLocation: null,
    refundDeadlineDate: "2027-06-01T10:00:00Z",
  } as const;

  it("says the old and the new date, and until when everything comes back at once", async () => {
    const { words, link } = await visitOrder({
      ...paid,
      lastChange,
      refundOption: "atOnce",
    });
    expect(words).toContain(
      "This concert moved from Saturday 3 July 2027, 20:00 to Saturday 10 July 2027, 20:00.",
    );
    expect(words).toContain("Return them before Tuesday 1 June 2027, 12:00");
    expect(link("Return tickets")).toBe(`/orders/${id}/return`);
  });

  it("says that the money comes back when the concert is cancelled", async () => {
    const { words } = await visitOrder({
      ...paid,
      orderStatus: "cancelled",
      musicEvent: { ...order().musicEvent, eventStatus: "cancelled" },
    });
    expect(words).toContain(
      "This concert is cancelled. Your money comes back by itself.",
    );
  });
});

async function visitReturn(more: Partial<Order>, chosen?: string) {
  backendAnswers({ Order: { order: order(more) } });
  const searchParams = Promise.resolve({ ticket: chosen });
  return shown(await ReturnPage({ ...props, searchParams }));
}

it("doesn't say that they let tickets go when the concert ended a held order", async () => {
  const cancelled = {
    orderStatus: "cancelled",
    musicEvent: { ...order().musicEvent, eventStatus: "cancelled" },
  } as const;
  const { words } = await visitOrder(cancelled);
  expect(words).toContain("Concert cancelled");
  expect(words).toContain("this order has no tickets");
  expect(words).not.toContain("money");
  const late = await visitOrder({
    ...cancelled,
    payment: { paymentStatus: "complete", refunds: [refund] },
  });
  expect(late.words).toContain("Your money comes back by itself.");
  expect(late.words).not.toMatch(/let these tickets go|Returned/);
});

describe("returning tickets", () => {
  const request = {
    id: "req_1",
    requestStatus: "open",
    amountInCents: 5000,
    priceCurrency: "EUR",
    declineReason: null,
    tickets: [{ id: "tic_1" }],
  } satisfies Partial<Order["refundRequests"][number]>;
  const withFee = {
    ...paid,
    refundOption: "onRequest",
    orderedItem: [
      line("Balcony seat", 4, 5000, {
        feeInCents: 500,
        tickets: [
          ticket(1),
          ticket(2, { seat: { rowName: "C", seatNumber: 4 } }),
          ticket(3, { ticketStatus: "cancelled" }),
          ticket(4, { ticketStatus: "shared" }),
        ],
      }),
    ],
  } satisfies Partial<Order>;

  it("starts at a ticket that is still theirs", async () => {
    const { rows, link } = await visitOrder(withFee);
    expect(rows.slice(0, 4)).toEqual([
      "Balcony seat 1 of 4 Return",
      "Balcony seat Row C, seat 4 Return",
      "Balcony seat 3 of 4 Returned",
      "Balcony seat 4 of 4 Someone else has it",
    ]);
    expect(link("Return")).toBe(`/orders/${id}/return?ticket=tic_1`);
  });

  it("isn't there when nothing can go back", async () => {
    const { words } = await visitOrder(paid);
    expect(words).not.toContain("Return");
    expect((await visitReturn(paid)).words).toContain(
      "There is nothing to return in this order now.",
    );
  });

  it("says first what comes back, without our fee, and who decides", async () => {
    const { words, buttons, html } = await visitReturn(withFee, "tic_2");
    expect(words).toContain("You get €50.00 back");
    expect(words).toContain(
      "The fee of €5.00 stays with Stagedoor. The organiser must accept.",
    );
    expect(buttons).toEqual(["Ask for €50.00 back"]);
    // Only the two that are still theirs.
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html.match(/checked=""/g)).toHaveLength(1);
  });

  it("gives back the fee too after a change, and nobody decides", async () => {
    const { words, buttons } = await visitReturn(
      { ...withFee, refundOption: "atOnce" },
      "tic_1",
    );
    expect(words).toContain("You get €55.00 back");
    expect(words).toContain("Nobody has to accept it.");
    expect(buttons).toEqual(["Return 1 ticket"]);
  });

  it.each([
    [
      "open",
      "Night Owls decides first. Until then your tickets stay valid.",
      true,
    ],
    ["inReview", "Stagedoor checks it too", true],
    ["approved", "Accepted", false],
    ["declined", "Declined", false],
    ["withdrawn", "Taken back", false],
  ] as const)(
    "shows a request that is %s",
    async (requestStatus, news, waits) => {
      const { words, buttons, rows, html } = await visitOrder({
        ...withFee,
        refundRequests: [{ ...request, requestStatus }],
      });
      expect(words).toContain(news);
      expect(words).toContain("1 ticket, €50.00 back");
      expect(buttons).toEqual(waits ? ["Take back the request"] : []);
      expect(rows[0]).toBe(
        `Balcony seat 1 of 4 ${waits ? "Asked back" : "Return"}`,
      );
      // So the answer shows without a reload.
      expect(freshEvery(html)).toBe(waits ? "20" : undefined);
    },
  );
});

const signedIn = (isShared: boolean) => {
  cookies.set("dashboardSession", "my-account");
  return backendAnswers({
    CurrentUser: {
      currentUser: { isShared, email: "ben@example.com" },
    },
    Order: { order: order() },
    Messages: { messages: [] },
  });
};
const tokenOf = (
  asked: ReturnType<typeof backendAnswers>,
  name: string,
): (string | null)[] =>
  asked
    .filter((one) => one.name === name)
    .map((one) => one.headers.get("authorization"));

describe("the customer with an account", () => {
  it("pays without typing an address", async () => {
    const asked = signedIn(false);
    const { words, html } = shown(await OrderPage(props));
    expect(tokenOf(asked, "Order")).toEqual(["Bearer my-account"]);
    expect(words).toContain("The confirmation goes to ben@example.com .");
    expect(html).not.toContain('type="text"');
  });

  it("is the guest of this browser while a demo account is used", async () => {
    const asked = signedIn(true);
    const { html } = shown(await OrderPage(props));
    expect(tokenOf(asked, "Order")).toEqual(["Bearer my-token"]);
    expect(html).toContain('value="guest-abcd"');
  });

  it("also sees the emails of this browser, where one for a new password comes", async () => {
    const asked = signedIn(false);
    await InboxPage();
    expect(tokenOf(asked, "Messages")).toEqual([
      "Bearer my-account",
      "Bearer my-token",
    ]);
  });

  it("never becomes the guest when we can't tell who is signed in", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    cookies.set("dashboardSession", "my-account");
    const asked = backendAnswers({ CurrentUser: "internal" });
    expect(shown(await OrderPage(props)).words).toContain(
      "We can't show your order right now.",
    );
    expect(tokenOf(asked, "Order")).toEqual([]);
  });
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
      LinkedOrder: { linkedOrder: { ...rest, refunds: [refund] } },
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
    const none = "You have no tickets.";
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
    expect(shown(await EmailNotFound()).words).toContain(
      "We can't find this email.",
    );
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

const visitTickets = (...tickets: Line["tickets"]) =>
  visitOrder({
    orderStatus: "paid",
    orderedItem: [line("Standing", tickets.length, 6000, { tickets })],
  });

const visitShare = async (one: Line["tickets"][number]) => {
  const item = line("Standing", 1, 6000, {
    discountInCents: 600,
    feeInCents: 315,
    tickets: [one],
  });
  backendAnswers({
    Order: { order: order({ orderStatus: "paid", orderedItem: [item] }) },
  });
  const searchParams = Promise.resolve({ ticket: "tic_1" });
  return shown(await SharePage({ ...props, searchParams }));
};

describe("sharing a ticket", () => {
  const link = {
    id: "til_1",
    label: "Noa",
    invitationStatus: "open",
    expires: "2027-07-10T18:00:00Z",
  } as const;
  it("is offered only for a ticket that can be shared", async () => {
    const some = await visitTickets(ticket(1, { isShareable: true }));
    expect(some.link("Send to a friend")).toBe(
      `/orders/${id}/share?ticket=tic_1`,
    );
    const none = await visitTickets(ticket(1));
    expect(none.link("Send to a friend")).toBeUndefined();
  });

  it("shows who has the link, who is paying and who has the ticket", async () => {
    const open = await visitTickets(ticket(1, { invitation: link }));
    expect(open.link("Link for Noa")).toBe(`/orders/${id}/share?ticket=tic_1`);
    // The friend can take it at any moment.
    expect(freshEvery(open.html)).toBe("20");
    const used = { ...link, invitationStatus: "accepted" } as const;
    const paying = await visitTickets(ticket(1, { invitation: used }));
    expect(paying.words).toContain("Noa is paying");
    const gone = await visitTickets(
      ticket(1, { ticketStatus: "shared", invitation: used }),
    );
    expect(gone.words).toContain("Noa has it");
    expect(gone.words).toContain("Your friends have them.");
    expect(gone.words).not.toContain("Enjoy the concert");
  });

  it("says what the friend pays: what was paid for it", async () => {
    const { words, buttons } = await visitShare(
      ticket(1, { isShareable: true }),
    );
    expect(words).toContain("Your friend pays €57.15");
    expect(buttons).toEqual(["Make the link"]);
  });

  it("takes back an open link, and offers nothing while a friend pays", async () => {
    const open = await visitShare(ticket(1, { invitation: link }));
    expect(open.buttons).toEqual(["Take back the link"]);
    const used = { ...link, invitationStatus: "accepted" } as const;
    const paying = await visitShare(ticket(1, { invitation: used }));
    expect(paying.buttons).toEqual([]);
    expect(paying.words).toContain("Noa opened the link and is paying now.");
    expect((await visitShare(ticket(1))).buttons).toEqual([]);
  });
});

/** An order without a ticket of its own any more. */
const endedOrder = (ticketStatus: "shared" | "cancelled") => ({
  orderStatus: "cancelled" as const,
  orderedItem: [
    line("Standing", 1, 6000, { tickets: [ticket(1, { ticketStatus })] }),
  ],
});

describe("the money of a ticket that went to a friend", () => {
  const musicEvent = {
    ...order().musicEvent,
    eventStatus: "cancelled",
  } as const;

  it("promises none to who got a gift, and says to the giver what comes back", async () => {
    const friend = await visitOrder({
      ...endedOrder("cancelled"),
      musicEvent,
      totalInCents: 0,
    });
    expect(friend.words).toContain("no money comes back to you");
    expect(friend.words).not.toContain("comes back by itself");
    const giver = await visitOrder({ ...endedOrder("shared"), musicEvent });
    expect(giver.words).toContain("for gifts comes back by itself");
    const returned = await visitOrder(endedOrder("shared"));
    expect(returned.words).toContain("You or your friends returned");
  });

  it("promises none to who got a gift after a change either", async () => {
    const postponed = {
      orderStatus: "paid",
      musicEvent: { ...musicEvent, eventStatus: "postponed" },
      lastChange: {
        kind: "postponed",
        previousStartDate: null,
        previousLocation: null,
        refundDeadlineDate: null,
      },
    } as const;
    expect((await visitOrder(postponed)).words).toContain(
      "get everything back",
    );
    expect(
      (await visitOrder({ ...postponed, totalInCents: 0 })).words,
    ).not.toContain("get everything back");
  });

  it("promises none when the concert is cancelled while they return a gift", () => {
    const words = wordsIn("en");
    expect(refusedWords(words, false)["concertCancelled"]).toContain(
      "comes back by itself",
    );
    expect(refusedWords(words, true)["concertCancelled"]).toContain(
      "no money comes back to you",
    );
  });
});

describe("a link that was just made", () => {
  const made = { id: "til_1", code: "New_1" };
  const invitation = { id: "til_1", invitationStatus: "open", label: "Noa" };
  const sharedTicket = (more: object, ticketStatus = "valid") =>
    ({ ticketStatus, invitation: { ...invitation, ...more } }) as Parameters<
      typeof stillOpen
    >[1];

  it("shows only while a friend can use it", () => {
    expect(stillOpen(made, sharedTicket({}))).toBe(made);
    expect(stillOpen(made, sharedTicket({ id: "til_2" }))).toBeUndefined();
    expect(stillOpen(made, sharedTicket({}, "shared"))).toBeUndefined();
    expect(
      stillOpen(made, sharedTicket({ invitationStatus: "withdrawn" })),
    ).toBeUndefined();
  });
});
