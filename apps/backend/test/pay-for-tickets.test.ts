import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
const log = vi.spyOn(console, "log");

beforeAll(async () => {
  office = await openBoxOffice();
});
beforeEach(() => {
  log.mockReset().mockImplementation(() => {});
});
afterEach(async () => {
  Object.assign(office.payments, {
    isDown: false,
    refundsFail: false,
    beforeAnswer: async () => {},
  });
  // So that nothing is left for the job of the next test.
  await office.waitAMinute();
  await office.runJob();
});
afterAll(() => office.close());

async function heldOrder(quantities = [2]) {
  const concert = await office.concert(quantities.map(() => 5));
  const guest = await office.guest();
  const { order } = await office.place(guest, concert, quantities);
  const { id } = order!;
  return {
    concert,
    guest,
    id,
    now: async () => (await office.ask("order", guest, { id })).order!,
  };
}

const count = async (table: string, orderId: string) => {
  const { rows } = await office.sql.query<{ count: number }>(
    {
      Ticket: `select count(*)::int from "Ticket" t
        join "ReservationItem" i on i.id = t."reservationItemId"
        join "Reservation" r on r.id = i."reservationId" where r."orderId" = $1`,
      Message: `select count(*)::int from "Message" m
        join "Notification" n on n.id = m."notificationId" where n."subjectId" = $1`,
      Payment: `select count(*)::int from "Payment" where "orderId" = $1`,
    }[table]!,
    [orderId.slice(4)],
  );
  return rows[0]!.count;
};

const charged = (id: string) => office.payments.payments.get(id);

describe("paying", () => {
  it("gives the tickets, numbered per type", async () => {
    const { concert, guest, id } = await heldOrder([2, 1]);
    const { order } = await office.pay(guest, id);
    expect(order).toMatchObject({
      orderStatus: "paid",
      payment: { paymentStatus: "complete", refund: null },
    });
    const positions = order!.orderedItem.map((item) =>
      item.tickets.map((ticket) => ticket.position),
    );
    expect(positions).toEqual([[1, 2], [1]]);
    expect(order!.orderedItem[0]!.tickets[0]!.id).toMatch(/^tkt_/);
    expect(await concert.mismatches()).toEqual([]);
    const { rows } = await office.sql.query(
      `select "toRecipient", "messageStatus" from "Message" m
       join "Notification" n on n.id = m."notificationId" where n."subjectId" = $1`,
      [id.slice(4)],
    );
    expect(rows).toEqual([
      { toRecipient: "guest-7f3a@example.com", messageStatus: "queued" },
    ]);
  });

  it("keeps the hold after a decline, so the guest can try again", async () => {
    const { guest, id } = await heldOrder();
    const declined = await office.pay(guest, id, "decline");
    expect(declined.order).toMatchObject({
      orderStatus: "paymentDue",
      payment: { paymentStatus: "declined" },
    });
    expect((await office.pay(guest, id)).order).toMatchObject({
      orderStatus: "paid",
      payment: { paymentStatus: "complete" },
    });
    expect(await count("Payment", id)).toBe(2);
  });

  it("charges once when someone clicks many times", async () => {
    const { guest, id, now } = await heldOrder();
    const answers = await Promise.all(
      Array.from({ length: 10 }, () => office.pay(guest, id)),
    );
    for (const { code, order } of answers) {
      expect([undefined, "orderClosed"]).toContain(code);
      // Never half of each, such as unpaid with tickets.
      if (order)
        expect([
          ["paymentDue", "open", 0],
          ["paid", "complete", 2],
        ]).toContainEqual([
          order.orderStatus,
          order.payment?.paymentStatus,
          order.orderedItem[0]!.tickets.length,
        ]);
    }
    expect((await now()).orderStatus).toBe("paid");
    expect(await count("Payment", id)).toBe(1);
    expect(await count("Ticket", id)).toBe(2);
    expect(await count("Message", id)).toBe(1);
  });

  it("still works when the time is up but the tickets are still held", async () => {
    const { concert, guest, id } = await heldOrder();
    await office.timeIsUp(concert);
    expect((await office.pay(guest, id)).order?.orderStatus).toBe("paid");
  });

  it.each([
    "ana@gmail.com",
    "ana@example.com.evil.org",
    "ana@evil.org\n@example.com",
    "@example.com",
    "",
  ])("refuses the address %j", async (email) => {
    const { guest, id } = await heldOrder();
    expect((await office.pay(guest, id, "succeed", email)).code).toBe(
      "invalidInput",
    );
    expect(await count("Payment", id)).toBe(0);
  });

  it("refuses an order that has ended", async () => {
    const { guest, id } = await heldOrder();
    await office.cancel(guest, id);
    expect((await office.pay(guest, id)).code).toBe("orderClosed");
  });

  it("does nothing for another guest, or without a session", async () => {
    const { id, now } = await heldOrder();
    expect((await office.pay(await office.guest(), id)).code).toBe("notFound");
    expect((await office.pay(undefined, id)).code).toBe("unauthenticated");
    expect((await now()).payment).toBeNull();
  });

  it("leaves no email address or token in the log", async () => {
    const { guest, id } = await heldOrder();
    office.payments.isDown = true;
    await office.pay(guest, id);
    const lines = JSON.stringify(log.mock.calls);
    expect(lines).toContain("no answer about a payment");
    expect(lines).not.toContain("example.com");
    expect(lines).not.toContain(guest);
  });

  it("does nothing without the app key, also with the owner's session", async () => {
    const { guest, id } = await heldOrder();
    const response = await fetch(office.api, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${guest}`,
      },
      body: JSON.stringify({
        id: "pay",
        variables: {
          input: {
            orderId: id,
            outcome: "succeed",
            email: "guest-7f3a@example.com",
          },
        },
      }),
    });
    expect(response.status).toBe(401);
    expect(await count("Payment", id)).toBe(0);
  });

  it("can still be let go after a decline", async () => {
    const { concert, guest, id } = await heldOrder();
    await office.pay(guest, id, "decline");
    const { order } = await office.cancel(guest, id);
    expect(order?.orderStatus).toBe("cancelled");
    expect((await concert.left()).types).toEqual([5]);
  });

  it.each(["User", "Message"])(
    "leaves no email address in the log when saving the %s breaks",
    async (table) => {
      const { guest, id } = await heldOrder();
      await office.sql.query(
        `alter table "${table}" add constraint broken check (false) not valid`,
      );
      try {
        await office.pay(guest, id);
      } finally {
        await office.sql.query(`alter table "${table}" drop constraint broken`);
      }
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain("example.com");
    },
  );

  it("gives tickets or the money back when letting go and the job come at the same moment", async () => {
    const orders = await Promise.all(
      Array.from({ length: 10 }, () => heldOrder()),
    );
    for (const { concert } of orders) await office.timeIsUp(concert);
    await Promise.all([
      ...orders.flatMap(({ guest, id }) => [
        office.pay(guest, id),
        office.cancel(guest, id),
      ]),
      office.runJob(),
      office.runJob(),
    ]);
    // For a refund that still has to be sent.
    await office.runJob();
    for (const { concert, id, now } of orders) {
      const { orderStatus, payment } = await now();
      const isPaid = orderStatus === "paid";
      expect(await count("Ticket", id)).toBe(isPaid ? 2 : 0);
      expect((await concert.left()).types).toEqual([isPaid ? 3 : 5]);
      if (isPaid) expect(payment?.refund).toBeNull();
      else if (payment?.paymentStatus === "complete")
        expect(payment.refund?.refundStatus).toBe("complete");
      expect(await concert.mismatches()).toEqual([]);
    }
  });
});

describe("a payment without an answer", () => {
  it("stays open, and the job finds out that it was paid", async () => {
    const { guest, id, now } = await heldOrder();
    const { order } = await office.pay(guest, id, "loseAnswer");
    expect(order).toMatchObject({
      orderStatus: "paymentDue",
      payment: { paymentStatus: "open" },
    });
    // Pressing again changes nothing, and neither does a job that runs too soon.
    expect((await office.pay(guest, id)).order?.payment).toEqual(
      order!.payment,
    );
    await office.runJob();
    expect((await now()).payment?.paymentStatus).toBe("open");

    await office.waitAMinute();
    await Promise.all([office.runJob(), office.runJob()]);
    expect((await now()).orderStatus).toBe("paid");
    expect(await count("Payment", id)).toBe(1);
    expect(await count("Ticket", id)).toBe(2);
    expect(await count("Message", id)).toBe(1);
  });

  it("is cancelled when it never arrived, so it can't pay later", async () => {
    const { guest, id, now } = await heldOrder();
    office.payments.isDown = true;
    const { order } = await office.pay(guest, id);
    office.payments.isDown = false;
    await office.waitAMinute();
    await office.runJob();
    expect((await now()).payment?.paymentStatus).toBe("cancelled");
    expect(charged(order!.payment!.id)).toBe("cancelled");
    expect((await office.pay(guest, id)).order?.orderStatus).toBe("paid");
  });

  it("can't be let go", async () => {
    const { guest, id, now } = await heldOrder();
    await office.pay(guest, id, "loseAnswer");
    expect((await office.cancel(guest, id)).code).toBe("paymentOpen");
    expect((await now()).orderStatus).toBe("paymentDue");
  });

  it("is finished later when giving the tickets breaks halfway", async () => {
    const { guest, id, now } = await heldOrder();
    await office.sql.query(`alter table "Message" rename to "Broken"`);
    try {
      await office.pay(guest, id);
    } finally {
      await office.sql.query(`alter table "Broken" rename to "Message"`);
    }
    expect(await now()).toMatchObject({
      orderStatus: "paymentDue",
      payment: { paymentStatus: "open" },
    });
    expect(await count("Ticket", id)).toBe(0);
    await office.waitAMinute();
    await office.runJob();
    expect((await now()).orderStatus).toBe("paid");
    expect(await count("Ticket", id)).toBe(2);
  });

  it("keeps the tickets for 5 more minutes, and is refunded after that", async () => {
    const { concert, guest, id, now } = await heldOrder();
    await office.pay(guest, id, "loseAnswer");
    office.payments.isDown = true;
    await office.waitAMinute();
    await office.timeIsUp(concert, 4);
    await office.runJob();
    expect((await now()).orderStatus).toBe("paymentDue");
    await office.timeIsUp(concert, 5);
    await office.runJob();
    expect(await now()).toMatchObject({
      orderStatus: "expired",
      payment: { paymentStatus: "open" },
    });
    expect((await concert.left()).types).toEqual([5]);

    office.payments.isDown = false;
    await office.runJob();
    expect(await now()).toMatchObject({
      orderStatus: "expired",
      payment: {
        paymentStatus: "complete",
        refund: { refundStatus: "complete", amount: "21.00" },
      },
    });
    expect(await count("Ticket", id)).toBe(0);
    expect(await count("Message", id)).toBe(0);
    expect((await concert.left()).types).toEqual([5]);
  });
});

it("releases a late hold at once when its payment was declined", async () => {
  const { concert, guest, id, now } = await heldOrder();
  await office.pay(guest, id, "decline");
  await office.timeIsUp(concert);
  await office.runJob();
  expect((await now()).orderStatus).toBe("expired");
});

it("tries a failed refund again, with the next number", async () => {
  const { concert, guest, id, now } = await heldOrder();
  // The tickets go back on sale while the provider is thinking.
  office.payments.beforeAnswer = async () => {
    await office.timeIsUp(concert, 5);
    await office.runJob();
  };
  office.payments.refundsFail = true;
  const { order } = await office.pay(guest, id);
  expect(order).toMatchObject({
    orderStatus: "expired",
    payment: { refund: { refundStatus: "open" } },
  });
  await office.runJob();
  expect((await now()).payment?.refund?.refundStatus).toBe("failed");
  office.payments.refundsFail = false;
  await office.runJob();
  const { refund } = (await now()).payment!;
  expect(refund?.refundStatus).toBe("complete");
  const keys = [...office.payments.refunds].filter(([key]) =>
    key.startsWith(refund!.id),
  );
  expect(keys).toEqual([
    [`${refund!.id}-1`, "failed"],
    [`${refund!.id}-2`, "complete"],
  ]);
});

it("sends the money back once when the answer about a refund is lost", async () => {
  const { concert, guest, id, now } = await heldOrder();
  office.payments.beforeAnswer = async () => {
    await office.timeIsUp(concert, 5);
    await office.runJob();
  };
  await office.pay(guest, id);
  const refund = office.payments.refund.bind(office.payments);
  const lost = vi
    .spyOn(office.payments, "refund")
    .mockImplementationOnce(async (asked) => {
      await refund(asked);
      throw new Error("the answer is lost");
    });
  await office.runJob();
  expect((await now()).payment?.refund?.refundStatus).toBe("open");
  await office.runJob();
  lost.mockRestore();
  const found = (await now()).payment!.refund!;
  expect(found.refundStatus).toBe("complete");
  const keys = [...office.payments.refunds.keys()].filter((key) =>
    key.startsWith(found.id),
  );
  expect(keys).toEqual([`${found.id}-1`]);
});

it("asks about every open payment, also when the oldest five get no answer", async () => {
  const orders = [];
  for (let made = 0; made < 6; made += 1) {
    const held = await heldOrder();
    const { order } = await office.pay(held.guest, held.id, "loseAnswer");
    orders.push({ ...held, paymentId: order!.payment!.id });
  }
  await office.waitAMinute();
  const oldest = orders.slice(0, 5).map(({ paymentId }) => paymentId);
  const settle = office.payments.settle.bind(office.payments);
  const unanswered = vi
    .spyOn(office.payments, "settle")
    .mockImplementation(async (id) => {
      if (oldest.includes(id)) throw new Error("no answer");
      return settle(id);
    });
  try {
    await office.runJob();
  } finally {
    unanswered.mockRestore();
  }
  expect((await orders[5]!.now()).orderStatus).toBe("paid");
});

it("finds other payments when the answer about some is missing", async () => {
  const orders = await Promise.all(
    Array.from({ length: 7 }, () => heldOrder()),
  );
  for (const { guest, id } of orders) await office.pay(guest, id, "loseAnswer");
  await office.waitAMinute();
  const settle = vi
    .spyOn(office.payments, "settle")
    .mockRejectedValueOnce(new Error("no answer"));
  await office.runJob();
  settle.mockRestore();
  const statuses = await Promise.all(
    orders.map(async ({ now }) => (await now()).orderStatus),
  );
  expect(statuses.filter((status) => status === "paid")).toHaveLength(6);
});

it("refuses a second payment, and more money back than was paid, in the database", async () => {
  const { guest, id } = await heldOrder();
  await office.pay(guest, id);
  const from = `from "Payment" where "orderId" = $1`;
  await expect(
    office.sql.query(
      `insert into "Payment" ("orderId", "amountInCents") select "orderId", "amountInCents" ${from}`,
      [id.slice(4)],
    ),
  ).rejects.toMatchObject({ constraint: "Payment_openOrComplete" });
  await expect(
    office.sql.query(
      `update "Payment" set "refundedInCents" = "amountInCents" + 1 where "orderId" = $1`,
      [id.slice(4)],
    ),
  ).rejects.toMatchObject({ constraint: "Payment_refundedInCents" });
});
