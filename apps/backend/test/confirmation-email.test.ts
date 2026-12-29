import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { connectDatabase } from "../src/database.ts";
import { openJobSender, startJobs } from "../src/jobs.ts";
import { findLinkUser } from "../src/modules/identity/index.ts";
import { openBoxOffice, type EmailAnswer } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
const log = vi.spyOn(console, "log");

beforeAll(async () => {
  office = await openBoxOffice();
});
beforeEach(async () => {
  log.mockReset().mockImplementation(() => {});
  Object.assign(office.emails, {
    isDown: false,
    losesAnswers: false,
    beforeAnswer: async () => {},
  });
  // So that nothing is left for the job of this test.
  await office.sql.query(
    `update "Message" set "messageStatus" = 'failed', "nextAttemptDate" = null
     where "nextAttemptDate" is not null`,
  );
});
afterAll(() => office.close());

async function paidOrder(
  options: { email?: string; name?: string; guest?: string } = {},
) {
  const concert = await office.concert([5], {
    musicEvent: { name: options.name ?? "The Late Trams" },
  });
  const guest = options.guest ?? (await office.guest());
  const id = (await office.place(guest, concert, [2])).order!.id;
  await office.pay(
    guest,
    id,
    "succeed",
    options.email ?? "guest-7f3a@example.com",
  );
  const messageId = office.requested.at(-1)!;
  const emailId = (sendNumber = 1) =>
    `msg_${messageId.replaceAll("-", "")}-${sendNumber}`;
  return {
    concert,
    guest,
    id,
    messageId,
    emailId,
    send: () => office.sendNow(messageId),
    code: (sendNumber = 1) =>
      /code=([\w-]{43})/.exec(
        office.emails.accepted.get(emailId(sendNumber))!.text,
      )![1]!,
    confirmation: async () =>
      (await office.ask("order", guest, { id })).order!.confirmation,
    status: async () =>
      (await office.ask("order", guest, { id })).order!.confirmation!
        .messageStatus,
    history: async () =>
      (
        await office.sql.query<{ kind: string }>(
          `select kind from "MessageHistory" where "messageId" = $1 order by id`,
          [messageId],
        )
      ).rows.map((row) => row.kind),
  };
}

const inbox = async (token: string | undefined) => {
  const { data, code } = await office.ask("messages", token);
  return { emails: data?.["messages"] as EmailAnswer[] | undefined, code };
};
const linked = async (id: string, code?: string, token?: string) =>
  (await office.ask("linkedOrder", token, { id }, code)).data?.["linkedOrder"];

describe("sending", () => {
  it("puts the email in the inbox, and hears that it arrived", async () => {
    const order = await paidOrder();
    expect(await order.confirmation()).toEqual({
      toRecipient: "guest-7f3a@example.com",
      messageStatus: "queued",
      isResendable: false,
    });
    await order.send();
    expect(await order.status()).toBe("sent");
    expect(await office.report(order.emailId(), "email.delivered")).toBe(204);
    expect(await order.status()).toBe("delivered");
    expect(await order.history()).toEqual([
      "attempted",
      "accepted",
      "delivered",
    ]);
    const { emails } = await inbox(order.guest);
    expect(emails).toMatchObject([
      {
        toRecipient: "guest-7f3a@example.com",
        subject: "Your tickets for The Late Trams",
      },
    ]);
    const { data } = await office.ask("message", order.guest, {
      id: emails![0]!.id,
    });
    expect(data?.["message"]).toEqual(emails![0]);
  });

  it("sends one email when many workers and the job come at once", async () => {
    const order = await paidOrder();
    await Promise.all([
      ...Array.from({ length: 8 }, order.send),
      office.sendDue(),
    ]);
    expect(office.emails.asked.get(order.emailId())).toBe(1);
    expect(await order.history()).toEqual(["attempted", "accepted"]);
  });

  it("tries again after the simulator was down", async () => {
    const order = await paidOrder();
    office.emails.isDown = true;
    await order.send();
    expect(await order.status()).toBe("queued");
    office.emails.isDown = false;
    await office.sendDue(); // Too early.
    expect(office.emails.accepted.has(order.emailId())).toBe(false);
    await office.waitForNextAttempt();
    await office.sendDue();
    expect(await order.status()).toBe("sent");
  });

  it("sends the same ID again when the answer is lost, and the first link works", async () => {
    const order = await paidOrder();
    office.emails.losesAnswers = true;
    await order.send();
    expect(await order.status()).toBe("queued");
    office.emails.losesAnswers = false;
    await office.waitForNextAttempt();
    await office.sendDue();
    expect(office.emails.asked.get(order.emailId())).toBe(2);
    expect((await inbox(order.guest)).emails).toHaveLength(1);
    expect(await linked(order.id, order.code())).toMatchObject({
      id: order.id,
    });
  });

  it("sends an email that was being sent when the worker stopped", async () => {
    const order = await paidOrder();
    await office.sql.query(
      `update "Message" set "messageStatus" = 'sending', attempts = 1,
         "nextAttemptDate" = now() + interval '1 minute' where id = $1`,
      [order.messageId],
    );
    await office.sendDue();
    expect(await order.status()).toBe("sending");
    await office.waitForNextAttempt();
    await office.sendDue();
    expect(await order.status()).toBe("sent");
  });

  it("waits longer each time, and fails after 8 attempts in about 22 hours", async () => {
    const order = await paidOrder();
    office.emails.isDown = true;
    const waits: number[] = [];
    for (let attempt = 1; attempt <= 8; attempt++) {
      await order.send();
      const { rows } = await office.sql.query<{ minutes: number | null }>(
        `select round(extract(epoch from "nextAttemptDate" - now()) / 60)::int as minutes
         from "Message" where id = $1`,
        [order.messageId],
      );
      if (rows[0]!.minutes !== null) waits.push(rows[0]!.minutes);
      await office.waitForNextAttempt();
    }
    expect(waits).toEqual([1, 5, 15, 60, 180, 360, 720]);
    expect(await order.confirmation()).toMatchObject({
      messageStatus: "failed",
      isResendable: true,
    });
    expect(JSON.stringify(log.mock.calls)).toContain(
      "failed after its last attempt",
    );
  });

  it("fails when the worker stopped during the last attempt", async () => {
    const order = await paidOrder();
    await office.sql.query(
      `update "Message" set "messageStatus" = 'sending', attempts = 8 where id = $1`,
      [order.messageId],
    );
    await order.send();
    expect(await order.status()).toBe("failed");
    expect(office.emails.asked.has(order.emailId())).toBe(false);
  });

  it("counts an attempt when the email can't be written", async () => {
    const order = await paidOrder();
    await office.sql.query(
      `update "Notification" set "subjectId" = uuidv7()
       where id = (select "notificationId" from "Message" where id = $1)`,
      [order.messageId],
    );
    await order.send();
    const { rows } = await office.sql.query(
      `select "messageStatus", attempts from "Message" where id = $1`,
      [order.messageId],
    );
    expect(rows).toEqual([{ messageStatus: "queued", attempts: 1 }]);
  });
});

it("saves the job in the transaction that asks for it, and the worker does it", async () => {
  const done: string[] = [];
  const database = connectDatabase(office.url);
  const [sender, worker] = await Promise.all([
    openJobSender(office.url, ["sendMessage"]),
    startJobs(office.url, {
      onRequest: { sendMessage: async (id) => done.push(id) },
    }),
  ]);
  try {
    const sendSoon = sender.sender("sendMessage");
    await expect(
      database.db.transaction(async (transaction) => {
        await sendSoon(transaction, "undone");
        throw new Error("it breaks after this");
      }),
    ).rejects.toThrow("it breaks");
    await database.db.transaction((transaction) =>
      sendSoon(transaction, "saved"),
    );
    await vi.waitFor(() => expect(done).toEqual(["saved"]), { timeout: 5000 });
  } finally {
    await Promise.all([sender.stop(), worker.stop()]);
    await database.close();
  }
});

describe("the email", () => {
  it("names the concert, the tickets and the total, in the time of the venue", async () => {
    const order = await paidOrder();
    await office.sql.query(
      `update "MusicEvent" set "startDate" = '2027-07-10T18:00:00Z', "doorTime" = '2027-07-10T17:00:00Z' where id = $1`,
      [order.concert.uuid],
    );
    await order.send();
    const { text, html } = office.emails.accepted.get(order.emailId())!;
    expect(text).toBe(
      `You paid €21.00 for 2 tickets. Enjoy the concert.

The Late Trams, Saturday 10 July 2027, 20:00, The Hall, Amsterdam. Doors open at 19:00.

2 × Type 1, €21.00

Open your order: https://stagedoor.example/orders/${order.id}/open?code=${order.code()}
Anyone with this link can see your tickets, so share it only with people you trust.

This is a demo. The concert is made up, and no ticket was really sold.`,
    );
    expect(html).toContain(
      "Saturday 10 July 2027, 20:00, The Hall, Amsterdam. Doors open at 19:00.",
    );
    expect(html).toContain(`/open?code=${order.code()}"`);
  });

  it("shows a name that is a piece of HTML as text, and keeps the subject on one line", async () => {
    const name = `<img src=x onerror="alert(1)">\r\nBcc: ana@example.com & 'co'`;
    const order = await paidOrder({ name });
    await order.send();
    const { subject, html } = office.emails.accepted.get(order.emailId())!;
    expect(subject).not.toMatch(/[\r\n]/);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });

  it("doesn't give the old date of a concert that was postponed", async () => {
    const order = await paidOrder();
    await office.sql.query(
      `update "MusicEvent" set "eventStatus" = 'postponed' where id = $1`,
      [order.concert.uuid],
    );
    await order.send();
    const { text } = office.emails.accepted.get(order.emailId())!;
    expect(text).toContain("postponed to a date that isn't known yet");
    expect(text).not.toContain("Enjoy");
  });
});

describe("a report", () => {
  it.each([
    ["another secret", { secret: `whsec_${btoa("another secret")}` }],
    ["a time 6 minutes ago", { time: new Date(Date.now() - 6 * 60_000) }],
    ["a changed body", { changeBody: (body: string) => `${body} ` }],
  ])("is refused with %s", async (_what, options) => {
    const order = await paidOrder();
    await order.send();
    expect(await office.report(order.emailId(), "email.bounced", options)).toBe(
      401,
    );
    expect(await order.status()).toBe("sent");
  });

  it("is refused without a signature", async () => {
    const response = await fetch(
      office.api.replace("/graphql", "/webhooks/email"),
      { method: "POST", body: "{}" },
    );
    expect(response.status).toBe(401);
  });

  it("counts once when it comes twice, also at the same time", async () => {
    const order = await paidOrder();
    await order.send();
    const report = () => office.report(order.emailId(), "email.delivered");
    expect(await Promise.all([report(), report(), report()])).toEqual([
      204, 204, 204,
    ]);
    expect(await order.history()).toEqual([
      "attempted",
      "accepted",
      "delivered",
    ]);
  });

  it("can come before we know that the email was accepted", async () => {
    const order = await paidOrder();
    office.emails.beforeAnswer = async () => {
      await office.report(order.emailId(), "email.bounced");
    };
    await order.send();
    expect(await order.status()).toBe("bounced");
  });

  it("ends the attempts when the answer was lost but the email arrived", async () => {
    const order = await paidOrder();
    office.emails.losesAnswers = true;
    await order.send();
    await office.report(order.emailId(), "email.delivered");
    await office.waitForNextAttempt();
    await office.sendDue();
    expect(await order.status()).toBe("delivered");
    expect(office.emails.asked.get(order.emailId())).toBe(1);
  });

  it("about something we don't know gets a yes, and changes nothing", async () => {
    const order = await paidOrder();
    await order.send();
    expect(await office.report(order.emailId(), "email.opened")).toBe(204);
    expect(await office.report("msg_1-1", "email.bounced")).toBe(204);
    expect(await office.report(order.emailId(2), "email.bounced")).toBe(204);
    expect(await order.status()).toBe("sent");
  });
});

async function bouncedOrder() {
  const order = await paidOrder({ email: "bounce@example.com" });
  await order.send();
  await office.report(order.emailId(), "email.bounced");
  return order;
}

describe("sending again", () => {
  it("sends to the corrected address, and ends the old link", async () => {
    const order = await bouncedOrder();
    expect((await inbox(order.guest)).emails).toEqual([]);
    expect(await linked(order.id, order.code())).toBeTruthy();
    const { order: answer } = await office.resend(
      order.guest,
      order.id,
      "ana@example.com",
    );
    expect(answer!.confirmation).toEqual({
      toRecipient: "ana@example.com",
      messageStatus: "queued",
      isResendable: false,
    });
    expect(await linked(order.id, order.code())).toBeNull();
    await office.sendNow(office.requested.at(-1)!);
    expect((await inbox(order.guest)).emails).toMatchObject([
      { toRecipient: "ana@example.com" },
    ]);
    expect(await linked(order.id, order.code(2))).toBeTruthy();
    // A late report about the first address.
    await office.report(order.emailId(), "email.bounced", {
      reportId: "late",
    });
    expect(await order.status()).toBe("sent");
  });

  it("counts a double click once", async () => {
    const order = await bouncedOrder();
    const again = () => office.resend(order.guest, order.id, "ana@example.com");
    const codes = (await Promise.all([again(), again()])).map(
      ({ code }) => code,
    );
    expect(new Set(codes)).toEqual(new Set(["alreadySent", undefined]));
    await order.send();
    expect(office.emails.accepted.has(order.emailId(2))).toBe(true);
  });

  it("works 3 times", async () => {
    const order = await bouncedOrder();
    for (let again = 2; again <= 4; again++) {
      const { code } = await office.resend(
        order.guest,
        order.id,
        "bounce@example.com",
      );
      expect(code).toBeUndefined();
      await order.send();
      await office.report(order.emailId(again), "email.bounced");
    }
    expect(await order.confirmation()).toMatchObject({
      messageStatus: "bounced",
      isResendable: false,
    });
    expect(
      (await office.resend(order.guest, order.id, "ana@example.com")).code,
    ).toBe("resendLimit");
  });

  it("is refused for a delivered email, a real address and an unpaid order", async () => {
    const order = await paidOrder();
    await order.send();
    await office.report(order.emailId(), "email.delivered");
    const { guest, id } = order;
    expect((await office.resend(guest, id, "ana@example.com")).code).toBe(
      "alreadySent",
    );
    expect(await linked(id, order.code())).toBeTruthy();
    expect((await office.resend(guest, id, "ana@gmail.com")).code).toBe(
      "invalidInput",
    );
    const held = await office.place(guest, await office.concert([5]), [1]);
    expect(
      (await office.resend(guest, held.order!.id, "ana@example.com")).code,
    ).toBe("notFound");
  });

  it("is refused for another guest, without a session, and with only a link", async () => {
    const order = await bouncedOrder();
    const send = (token: string | undefined, code?: string) =>
      office.ask(
        "resend",
        token,
        { input: { orderId: order.id, email: "ana@example.com" } },
        code,
      );
    expect((await send(await office.guest())).code).toBe("notFound");
    expect((await send(undefined, order.code())).code).toBe("unauthenticated");
    expect(await order.status()).toBe("bounced");
  });
});

describe("the inbox", () => {
  it("shows nobody else's emails", async () => {
    const order = await paidOrder();
    await order.send();
    const [email] = (await inbox(order.guest)).emails!;
    const other = await office.guest();
    // The same address says nothing about whose email it is.
    const same = await paidOrder({ guest: other });
    await same.send();
    const { emails } = await inbox(other);
    expect(emails!.map(({ text }) => text.includes(order.id))).toEqual([false]);
    const open = (token?: string, code?: string) =>
      office.ask("message", token, { id: email!.id }, code);
    expect((await open(other)).data?.["message"]).toBeNull();
    expect((await open(undefined, order.code())).code).toBe("unauthenticated");
    expect((await inbox(undefined)).code).toBe("unauthenticated");
  });

  it("shows the newest 20", async () => {
    const guest = await office.guest();
    const orders: string[] = [];
    for (let count = 0; count < 21; count++) {
      const order = await paidOrder({ guest });
      await order.send();
      orders.push(order.id);
    }
    const { emails } = await inbox(guest);
    expect(emails).toHaveLength(20);
    expect(emails![0]!.text).toContain(orders.at(-1));
    expect(emails!.some(({ text }) => text.includes(orders[0]!))).toBe(false);
  });
});

describe("the link", () => {
  it("shows the order and its tickets without a session, as often as you like", async () => {
    const order = await paidOrder();
    await order.send();
    for (let again = 0; again < 2; again++)
      expect(await linked(order.id, order.code())).toMatchObject({
        id: order.id,
        orderStatus: "paid",
        ticketCount: 2,
        refund: null,
        orderedItem: [{ tickets: [{}, {}] }],
      });
  });

  it("opens only its own order, and nothing without a code", async () => {
    const order = await paidOrder();
    await order.send();
    const other = await paidOrder({ guest: order.guest });
    await other.send();
    expect(await linked(other.id, order.code())).toBeNull();
    expect(await linked(order.id)).toBeNull();
    // Not even with the session of the guest: that is what the query "order" is for.
    expect(await linked(order.id, undefined, order.guest)).toBeNull();
    expect(await linked("ord_1", order.code())).toBeNull();
  });

  it("gives no right to do or see anything else", async () => {
    const order = await paidOrder();
    await order.send();
    const input = {
      orderId: order.id,
      email: "ana@example.com",
      outcome: "succeed",
    };
    const code = order.code();
    for (const token of [undefined, code])
      expect(
        [
          await office.ask("order", token, { id: order.id }, code),
          await office.ask("orders", token, { first: 5 }, code),
          await office.ask("pay", token, { input }, code),
          await office.ask(
            "cancel",
            token,
            { input: { orderId: order.id } },
            code,
          ),
        ].map((answer) => answer.code),
      ).toEqual(Array(4).fill("unauthenticated"));
  });

  it("works until 7 days after the concert starts", async () => {
    const order = await paidOrder();
    await order.send();
    const { rows } = await office.sql.query<{ days: number }>(
      `select extract(epoch from t.expires - e."startDate")::int / 86400 as days
       from "GuestAccessToken" t join "MusicEvent" e on e.id = $2 where t."orderId" = $1`,
      [order.id.slice(4), order.concert.uuid],
    );
    expect(rows).toEqual([{ days: 7 }]);
    await office.sql.query(
      `update "GuestAccessToken" set expires = now() where "orderId" = $1`,
      [order.id.slice(4)],
    );
    expect(await linked(order.id, order.code())).toBeNull();
  });

  it("is kept only as a hash", async () => {
    const order = await paidOrder();
    await order.send();
    const { rows } = await office.sql.query<Record<string, unknown>>(
      `select * from "GuestAccessToken" where "orderId" = $1`,
      [order.id.slice(4)],
    );
    expect(JSON.stringify(rows)).not.toContain(order.code());
    expect(
      await findLinkUser(
        office.db,
        rows[0]!["orderId"] as string,
        rows[0]!["tokenHash"] as string,
      ),
    ).toBeNull();
  });
});

it("leaves no code and no address in the log", async () => {
  const order = await paidOrder({ email: "bounce@example.com" });
  office.emails.losesAnswers = true;
  await order.send();
  await office.report(order.emailId(), "email.bounced");
  await office.resend(order.guest, order.id, "ana@example.com");
  await linked(order.id, order.code());
  await office.report("msg_1-1", "email.bounced");
  const lines = JSON.stringify(log.mock.calls);
  expect(lines).toContain(order.emailId().slice(0, -2));
  expect(lines).not.toMatch(/example\.com|code=/);
  expect(lines).not.toContain(order.code());
});
