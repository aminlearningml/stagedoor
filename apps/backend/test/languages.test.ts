// Emails in the language of the customer (RFC-007, section 12).
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Order } from "../src/generated/graphql.ts";
import { confirmationEmail } from "../src/modules/orders/confirmation-email.ts";
import { orderEmail } from "../src/modules/orders/order-emails.ts";
import { textsIn } from "../src/texts/index.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;

beforeAll(async () => {
  office = await openBoxOffice();
});
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => office.close());

const speak = (token: string | undefined, language: string) =>
  office.ask("setLanguage", token, { input: { language } });

/** A paid order, its confirmation not sent yet. */
async function paidOrder(guest: string, email: string) {
  const concert = await office.concert([5]);
  const id = (await office.place(guest, concert, [2])).order!.id;
  await office.pay(guest, id, "succeed", email);
  const messageId = office.requested.at(-1)!;
  return {
    async send() {
      await office.sendNow(messageId);
      return office.emails.accepted.get(
        `msg_${messageId.replaceAll("-", "")}-1`,
      )!;
    },
  };
}

describe("choosing a language", () => {
  it("writes the email in the language of the moment that it is sent", async () => {
    const guest = await office.guest();
    const order = await paidOrder(guest, "guest-nl@example.com");
    // Chosen after paying, and before the email goes out.
    expect((await speak(guest, "nl")).data?.["setLanguage"]).toBe("nl");

    const email = await order.send();

    expect(email.subject).toMatch(/^Je tickets voor /);
    expect(email.text).toContain("Je hebt €");
    expect(email.text).toContain("Open je bestelling: ");
    expect(email.html).toContain('<html lang="nl">');
  });

  it("is English until someone chooses", async () => {
    const order = await paidOrder(await office.guest(), "guest-en@example.com");

    expect((await order.send()).subject).toMatch(/^Your tickets for /);
  });

  it("goes along to a new account, and to its email for a new password", async () => {
    const guest = await office.guest();
    await speak(guest, "nl");
    const email = "lies@example.com";
    const signedUp = await office.ask("signUp", guest, {
      input: {
        name: "Lies",
        email,
        passphrase: "a long and quiet passphrase",
        addsGuestOrders: false,
      },
    });
    const { token } = signedUp.data!["signUp"] as { token: string };
    const language = async () =>
      (await office.ask("language", token)).data?.["currentUser"];
    expect(await language()).toEqual({ language: "nl" });

    await office.ask("requestReset", undefined, { input: { email } });
    await office.sendDue();

    const reset = [...office.emails.accepted.values()].find(
      (one) => one.to === email,
    )!;
    expect(reset.subject).toBe("Stel een nieuw wachtwoord in");
    // An account chooses for itself.
    await speak(token, "en");
    expect(await language()).toEqual({ language: "en" });
  });

  it("refuses a language that the site doesn't have, and a caller without a session", async () => {
    const guest = await office.guest();

    const unknown = await speak(guest, "fr");
    expect([unknown.code, unknown.field]).toEqual(["invalidInput", "language"]);
    expect((await speak(undefined, "nl")).code).toBe("unauthenticated");
    expect(await office.ask("siteSettings", undefined)).toMatchObject({
      data: { siteSettings: { languages: ["en", "nl"] } },
    });
  });
});

/** An order with just what the emails read. */
const order = (eventStatus: string, kind?: string) =>
  ({
    priceCurrency: "EUR",
    ticketCount: 1,
    totalInCents: 4143,
    musicEvent: {
      name: "Nachtegaal",
      eventStatus,
      startDate: new Date("2027-07-10T18:00:00Z"),
      doorTime: new Date("2027-07-10T17:00:00Z"),
      location: {
        name: "Paradiso",
        addressLocality: "Amsterdam",
        timeZone: "Europe/Amsterdam",
      },
      lastChange: kind && {
        kind,
        previousStartDate: new Date("2027-07-03T18:00:00Z"),
        previousLocation: { name: "Melkweg" },
        refundDeadlineDate: new Date("2027-07-08T18:00:00Z"),
      },
    },
    orderedItem: [
      {
        name: "Balcony",
        orderQuantity: 1,
        priceInCents: 4143,
        tickets: [{ id: "tic_1" }],
      },
    ],
    payment: {
      refunds: [{ reason: "eventCancelled", amountInCents: 4143 }],
    },
    refundRequests: ["approved", "declined"].map((requestStatus) => ({
      id: requestStatus,
      requestStatus,
      amountInCents: 4000,
      declineReason: "Te laat",
      tickets: [{ id: "tic_1", seat: { rowName: "B", seatNumber: 4 } }],
    })),
  }) as unknown as Order;

describe("the Dutch emails", () => {
  const words = textsIn("nl");
  const link = "http://localhost/orders/ord_1";

  it("says the date and the amount in Dutch", () => {
    const { text } = confirmationEmail(order("scheduled"), link, words);

    expect(text).toContain("zaterdag 10 juli 2027");
    expect(text).toMatch(/Je hebt €\s41,43 betaald voor 1 ticket\./);
    expect(text).toContain("De deuren gaan open om 19:00.");
  });

  it.each([
    ["musicEventCancelled", order("cancelled"), undefined, "Geannuleerd: "],
    ["musicEventPostponed", order("postponed"), undefined, "Uitgesteld: "],
    [
      "musicEventMoved",
      order("rescheduled", "rescheduled"),
      undefined,
      "Nieuwe datum: ",
    ],
    [
      "musicEventMoved",
      order("scheduled", "venueChanged"),
      undefined,
      "Nieuwe locatie: ",
    ],
    ["refundDecided", order("scheduled"), "approved", "Je terugbetaling: "],
    ["refundDecided", order("scheduled"), "declined", "Je terugbetaling: "],
  ])("has no English left in %s", (template, about, requestId, subject) => {
    const email = orderEmail(about, link, { words, template, requestId });

    expect(email.subject).toBe(`${subject}Nachtegaal`);
    expect(email.text).not.toMatch(/\b(your|you|the|are|and|get)\b/i);
  });
});
