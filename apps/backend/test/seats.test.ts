// Numbered seats (RFC-006, section 7).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoSeatMap } from "../src/demo/seat-maps.ts";
import { venues } from "../src/demo/venues.ts";
import { writeId } from "../src/ids.ts";
import {
  addMusicGroups,
  addOffers,
  addSeatMap,
} from "../src/modules/catalog/index.ts";
import { addStock, addStockPools } from "../src/modules/inventory/index.ts";
import { openBoxOffice } from "./box-office.ts";

let office: Awaited<ReturnType<typeof openBoxOffice>>;
let map: Awaited<ReturnType<typeof addSeatMap>>;

const row = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    rowName: "A",
    seatNumber: index + 1,
    x: index,
    y: 0,
  }));

/** Two seated areas of one row each, and a standing one. */
const smallMap = (placeId: string, name: string) => {
  return addSeatMap(office.db, { placeId, name }, [
    { name: "Floor", kind: "standing", capacity: 100, seats: [] },
    { name: "Balcony", kind: "seated", capacity: 20, seats: row(20) },
    { name: "Loge", kind: "seated", capacity: 4, seats: row(4) },
  ]);
};

beforeAll(async () => {
  office = await openBoxOffice();
  map = await smallMap(office.placeId, "With balcony");
});
afterAll(() => office.close());

const areaId = (index: number, of = map) =>
  writeId("SeatMapArea", of.areas[index]!.id);

async function seatsOf(index: number, of = map): Promise<string[]> {
  const { data } = await office.ask("seats", undefined, {
    seatMapAreaId: areaId(index, of),
  });
  return (data!["seats"] as { id: string }[]).map((one) => one.id);
}

/**
 * A published concert with a ticket type for the floor and the loge, and two that share the
 * balcony: an ordinary one and one for children, of which there are 5.
 */
async function seated() {
  const concert = await office.concert([], {
    musicEvent: { seatMapId: map.id },
  });
  const types = [
    { name: "Standing", area: 0, capacity: 100 },
    { name: "Balcony", area: 1, capacity: 20 },
    { name: "Child", area: 1, capacity: 5 },
    { name: "VIP", area: 2, capacity: 4 },
  ];
  const offerIds = await addOffers(
    office.db,
    types.map((type) => ({
      musicEventId: concert.uuid,
      name: type.name,
      priceInCents: 2000,
      priceCurrency: "EUR",
      validFrom: new Date(Date.now() - 86_400_000),
      offerStatus: "active" as const,
      seatMapAreaId: map.areas[type.area]!.id,
    })),
  );
  const pools = await addStockPools(
    office.db,
    map.areas.map((area) => ({
      musicEventId: concert.uuid,
      name: area.name,
      seatMapAreaId: area.id,
      capacity: area.capacity,
      available: area.capacity,
    })),
  );
  await addStock(
    office.db,
    types.map((type, index) => ({
      offerId: offerIds[index]!,
      musicEventId: concert.uuid,
      stockPoolId: pools[type.area]!,
      capacity: type.capacity,
      available: type.capacity,
    })),
  );
  const [standing, balcony, child, vip] = offerIds.map((id) =>
    writeId("Offer", id),
  ) as [string, string, string, string];
  return { ...concert, standing, balcony, child, vip };
}

type Line = { offerId: string; orderQuantity: number; seatIds?: string[] };

const line = (offerId: string, ...seatIds: string[]): Line => ({
  offerId,
  orderQuantity: seatIds.length,
  seatIds,
});

const hold = (
  token: string,
  concert: { id: string },
  orderedItem: Line[],
  key: string = randomUUID(),
) =>
  office.ask("place", token, {
    input: { idempotencyKey: key, musicEventId: concert.id, orderedItem },
  });

async function taken(concert: { id: string }, index = 1) {
  const { data } = await office.ask("taken", undefined, {
    musicEventId: concert.id,
    seatMapAreaId: areaId(index),
  });
  return data!["takenSeatIds"] as string[] | null;
}

interface Seated {
  orderStatus: string;
  orderedItem: {
    name: string;
    seats: { id: string; rowName: string; seatNumber: number }[];
    tickets: { position: number; seat: { id: string } | null }[];
  }[];
}

const orderSeats = async (token: string, id: string) =>
  (await office.ask("orderSeats", token, { id })).data!["order"] as Seated;

const seatsByName = (one: Seated) =>
  Object.fromEntries(
    one.orderedItem.map((item) => [
      item.name,
      item.seats.map((seat) => seat.id),
    ]),
  );

describe("choosing seats", () => {
  it("shows the seats of an area by number, and none for a standing area", async () => {
    const { data } = await office.ask("seats", undefined, {
      seatMapAreaId: areaId(1),
    });
    const seats = data!["seats"] as { seatNumber: number; areaName: string }[];
    expect(seats.map((one) => one.seatNumber)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1),
    );
    expect(seats[0]).toMatchObject({ areaName: "Balcony", rowName: "A" });
    expect(await seatsOf(0)).toEqual([]);
    const unknown = await office.ask("seats", undefined, {
      seatMapAreaId: writeId("SeatMapArea", randomUUID()),
    });
    expect(unknown.data!["seats"]).toBeNull();
  });

  it("shows the map of a concert and the area of each ticket type", async () => {
    const concert = await seated();
    const { data } = await office.ask("concertMap", undefined, {
      id: concert.id,
    });
    expect(data!["musicEvent"]).toMatchObject({
      seatMap: { id: writeId("SeatMap", map.id) },
      location: { seatMap: [{ id: writeId("SeatMap", map.id) }] },
    });
    const { offers } = data!["musicEvent"] as {
      offers: { name: string; seatMapArea: { kind: string } }[];
    };
    expect(
      Object.fromEntries(offers.map((one) => [one.name, one.seatMapArea.kind])),
    ).toEqual({
      Standing: "standing",
      Balcony: "seated",
      Child: "seated",
      VIP: "seated",
    });
  });

  it("holds them, shows them as taken, and puts them on the tickets", async () => {
    const concert = await seated();
    const [a, b, c] = (await seatsOf(1)) as [string, string, string];
    const guest = await office.guest();
    const { order, code } = await hold(guest, concert, [
      line(concert.balcony, c, a),
      line(concert.child, b),
      { offerId: concert.standing, orderQuantity: 2 },
    ]);
    expect(code).toBeUndefined();
    expect(await taken(concert)).toEqual([a, b, c]);
    expect(await taken(concert, 2)).toEqual([]);
    const held = await orderSeats(guest, order!.id);
    expect(seatsByName(held)).toEqual({
      Balcony: [a, c],
      Child: [b],
      Standing: [],
    });

    await office.pay(guest, order!.id);
    const paid = await orderSeats(guest, order!.id);
    for (const item of paid.orderedItem)
      expect(item.tickets.map((ticket) => ticket.seat?.id ?? null)).toEqual(
        item.name === "Standing" ? [null, null] : seatsByName(paid)[item.name],
      );
    expect(await taken(concert)).toEqual([a, b, c]);
    expect(await concert.mismatches()).toEqual([]);
  });

  it("refuses a seat that someone else holds, and takes nothing of that order", async () => {
    const concert = await seated();
    const [a, b] = (await seatsOf(1)) as [string, string];
    await hold(await office.guest(), concert, [line(concert.balcony, a)]);
    const second = await office.guest();
    const before = await concert.left();
    const refused = await hold(second, concert, [
      line(concert.balcony, b, a),
      { offerId: concert.standing, orderQuantity: 1 },
    ]);
    expect(refused.code).toBe("seatTaken");
    expect(await taken(concert)).toEqual([a]);
    expect(await concert.left()).toEqual(before);
    // Nothing is left of the refused order, so they can choose again.
    const again = await hold(second, concert, [line(concert.balcony, b)]);
    expect(again.code).toBeUndefined();
  });

  it("has the same seat free for another concert", async () => {
    const [first, other] = [await seated(), await seated()];
    const [a] = (await seatsOf(1)) as [string];
    for (const concert of [first, other])
      expect(
        (await hold(await office.guest(), concert, [line(concert.balcony, a)]))
          .code,
      ).toBeUndefined();
  });

  it("gives one seat to one of two guests who ask at the same moment", async () => {
    const [a] = (await seatsOf(1)) as [string];
    for (let round = 0; round < 10; round += 1) {
      const concert = await seated();
      const guests = [await office.guest(), await office.guest()];
      const answers = await Promise.all(
        guests.map((guest) => hold(guest, concert, [line(concert.balcony, a)])),
      );
      expect(
        answers
          .map((one) => one.code ?? "held")
          .toSorted((one, other) => one.localeCompare(other)),
      ).toEqual(["held", "seatTaken"]);
      expect(await concert.mismatches()).toEqual([]);
    }
  });

  it("gives each seat one owner when 50 guests want overlapping seats at once", async () => {
    const concert = await seated();
    const seats = await seatsOf(1);
    const guests = await Promise.all(
      Array.from({ length: 50 }, () => office.guest()),
    );
    const answers = await Promise.all(
      guests.map((guest, index) => {
        const three = [0, 1, 2].map(
          (step) => seats[(index * 7 + step) % seats.length]!,
        );
        // Each asks in another order, and across two ticket types.
        const [first, ...rest] = index % 2 ? three.toReversed() : three;
        return hold(guest, concert, [
          line(concert.balcony, ...rest),
          line(concert.child, first!),
        ]);
      }),
    );
    const won = answers.filter((one) => !one.code);
    const lost = new Set(answers.map((one) => one.code));
    expect(won.length).toBeGreaterThan(0);
    // The children's tickets run out after 5 orders.
    expect(lost).toContain("seatTaken");
    expect(await taken(concert)).toHaveLength(won.length * 3);
    const { rows } = await office.sql.query(
      `select "seatId" from "SeatAllocation" where "musicEventId" = $1 and "dateReleased" is null
       group by "seatId" having count(*) > 1`,
      [concert.uuid],
    );
    expect(rows).toEqual([]);
    expect(await concert.mismatches()).toEqual([]);
  });

  it("answers a retry with the same order, and refuses its key for other seats", async () => {
    const concert = await seated();
    const [a, b, c] = (await seatsOf(1)) as [string, string, string];
    const guest = await office.guest();
    const key = randomUUID();
    const first = await hold(
      guest,
      concert,
      [line(concert.balcony, a, b)],
      key,
    );
    const retry = await hold(
      guest,
      concert,
      [line(concert.balcony, b, a)],
      key,
    );
    expect(retry.order!.id).toBe(first.order!.id);
    const other = await hold(
      guest,
      concert,
      [line(concert.balcony, a, c)],
      key,
    );
    expect(other.code).toBe("keyReused");
  });

  it("refuses a wrong choice, and names the field", async () => {
    const concert = await seated();
    const [a, b] = (await seatsOf(1)) as [string, string];
    const [loge] = (await seatsOf(2)) as [string];
    const elsewhere = await smallMap(office.placeId, "Another plan");
    const [foreign] = (await seatsOf(1, elsewhere)) as [string];
    const guest = await office.guest();
    const { balcony, child, standing } = concert;
    const cases: [Line[], string][] = [
      [[{ offerId: balcony, orderQuantity: 1 }], "orderedItem.0.seatIds"],
      [[{ ...line(balcony, a), orderQuantity: 2 }], "orderedItem.0.seatIds"],
      [[{ ...line(balcony, a, b), orderQuantity: 1 }], "orderedItem.0.seatIds"],
      [[line(balcony, a, a)], "orderedItem.0.seatIds.1"],
      [[line(balcony, a), line(child, a)], "orderedItem.1.seatIds.0"],
      [[line(balcony, loge)], "orderedItem.0.seatIds.0"],
      [[line(balcony, a, foreign)], "orderedItem.0.seatIds.1"],
      [[line(balcony, areaId(1))], "orderedItem.0.seatIds.0"],
      [
        [line(balcony, writeId("Seat", randomUUID()))],
        "orderedItem.0.seatIds.0",
      ],
      [[line(standing, a)], "orderedItem.0.seatIds"],
    ];
    for (const [items, field] of cases) {
      const answer = await hold(guest, concert, items);
      expect([answer.code, answer.field]).toEqual(["invalidInput", field]);
    }
    expect(await taken(concert)).toEqual([]);
  });

  it("refuses seats for a concert without a seat map", async () => {
    const plain = await office.concert([10]);
    const [a] = (await seatsOf(1)) as [string];
    const answer = await hold(await office.guest(), plain, [
      line(plain.offers[0]!, a),
    ]);
    expect([answer.code, answer.field]).toEqual([
      "invalidInput",
      "orderedItem.0.seatIds",
    ]);
    expect(await taken(plain)).toBeNull();
  });

  it("doesn't tell what is taken of a concert that isn't published", async () => {
    const concert = await office.concert([], {
      musicEvent: { seatMapId: map.id, datePublished: null },
    });
    expect(await taken(concert)).toBeNull();
  });
});

const chooseOne = async () => {
  const concert = await seated();
  const [a] = (await seatsOf(1)) as [string];
  const guest = await office.guest();
  const { order } = await hold(guest, concert, [line(concert.balcony, a)]);
  const someoneElse = async () =>
    (await hold(await office.guest(), concert, [line(concert.balcony, a)]))
      .code;
  return { concert, a, guest, order: order!, someoneElse };
};

describe("a seat becomes free again", () => {
  it("when the customer lets go of it", async () => {
    const { concert, a, guest, order, someoneElse } = await chooseOne();
    await office.cancel(guest, order.id);
    expect(await taken(concert)).toEqual([]);
    // The order still says what they chose.
    const [item] = (await orderSeats(guest, order.id)).orderedItem;
    expect(item!.seats.map((seat) => seat.id)).toEqual([a]);
    expect(await someoneElse()).toBeUndefined();
    expect(await concert.mismatches()).toEqual([]);
  });

  it("when the time is up, and a late payment doesn't take it back", async () => {
    const { concert, a, guest, order, someoneElse } = await chooseOne();
    // The tickets go back on sale, and to someone else, while the provider is thinking.
    office.payments.beforeAnswer = async () => {
      office.payments.beforeAnswer = async () => {};
      await office.timeIsUp(concert, 6);
      await office.runJob();
      expect(await taken(concert)).toEqual([]);
      expect(await someoneElse()).toBeUndefined();
    };
    await office.pay(guest, order.id);
    expect(await taken(concert)).toEqual([a]);
    expect(await concert.mismatches()).toEqual([]);
    const late = await orderSeats(guest, order.id);
    expect(late.orderStatus).toBe("expired");
    expect(late.orderedItem[0]!.tickets).toEqual([]);
  });
});

const type = (name: string, area: number, capacity: number) => ({
  name,
  priceInCents: 2500,
  capacity,
  seatMapAreaId: areaId(area),
  validFrom: new Date(Date.now() - 86_400_000).toISOString(),
});

describe("a draft with a seat map", () => {
  let owner: string;
  let artist: string;
  beforeAll(async () => {
    owner = (await office.colleague("owner")).token;
    const [id] = await addMusicGroups(office.db, [{ name: "Zinc Parade" }]);
    artist = writeId("MusicGroup", id!);
  });

  const create = (change: object) =>
    office.ask("createSeated", owner, {
      input: {
        organizerId: writeId("Organization", office.organizerId),
        musicEvent: {
          performerIds: [artist],
          placeId: writeId("Place", office.placeId),
          startDate: new Date(Date.now() + 30 * 86_400_000).toISOString(),
          seatMapId: writeId("SeatMap", map.id),
          offers: [type("Standing", 0, 100), type("Balcony", 1, 20)],
          ...change,
        },
      },
    });

  it("has the places of the areas that have a ticket type", async () => {
    const { data, code } = await create({
      offers: [
        type("Balcony", 1, 20),
        type("Child", 1, 5),
        type("Balcony", 2, 4),
      ],
    });
    expect(code).toBeUndefined();
    expect(data!["createMusicEvent"]).toMatchObject({
      seatMap: { id: writeId("SeatMap", map.id) },
      sales: { capacity: 24, left: 24 },
    });
  });

  it("refuses what doesn't fit the map, and names the field", async () => {
    const otherPlace = writeId("SeatMapArea", randomUUID());
    const cases: [object, string][] = [
      [{ seatMapId: writeId("SeatMap", randomUUID()) }, "seatMapId"],
      [{ capacity: 100 }, "capacity"],
      [{ seatMapId: null, capacity: 100 }, "offers.0.seatMapAreaId"],
      [{ seatMapId: null, offers: [] }, "capacity"],
      [
        { offers: [{ ...type("Balcony", 1, 5), seatMapAreaId: null }] },
        "offers.0.seatMapAreaId",
      ],
      [
        { offers: [{ ...type("Balcony", 1, 5), seatMapAreaId: otherPlace }] },
        "offers.0.seatMapAreaId",
      ],
      [{ offers: [type("Balcony", 1, 21)] }, "offers.0.capacity"],
      [{ offers: [type("VIP", 2, 4), type("VIP", 2, 4)] }, "offers.1.name"],
      [
        { offers: Array.from({ length: 11 }, () => type("VIP", 2, 1)) },
        "offers",
      ],
    ];
    for (const [change, field] of cases) {
      const answer = await create(change);
      expect([answer.code, answer.field]).toEqual(["invalidInput", field]);
    }
  });
});

describe("the demo seat maps", () => {
  it("never have more places than their venue holds, or 2,000 seats in an area", () => {
    for (const key of ["paradiso", "ziggoDome"] as const) {
      const { areas } = demoSeatMap(key);
      const places = areas.reduce((total, area) => total + area.capacity, 0);
      expect(places).toBeLessThanOrEqual(venues[key].maximumAttendeeCapacity);
      for (const area of areas)
        expect(area.seats.length).toBeLessThanOrEqual(2000);
    }
  });
});

describe("a seat of a returned ticket", () => {
  it("is free again, and only that one", async () => {
    const concert = await seated();
    const [first, second] = await seatsOf(1);
    const guest = await office.guest();
    const placed = await office.ask("place", guest, {
      input: {
        idempotencyKey: randomUUID(),
        musicEventId: concert.id,
        orderedItem: [line(concert.balcony, first!, second!)],
      },
    });
    const { id } = placed.order!;
    const paid = await office.pay(guest, id);
    const ticketId = paid.order!.orderedItem[0]!.tickets[0]!.id;
    const asked = await office.ask("requestRefund", guest, {
      input: { orderId: id, ticketIds: [ticketId], reason: "ill" },
    });
    const [request] = (
      asked.data!["requestRefund"] as { refundRequests: { id: string }[] }
    ).refundRequests;
    await office.ask("accept", await office.stagedoor("admin"), {
      input: { refundRequestId: request!.id },
    });

    const { data } = await office.ask("taken", undefined, {
      musicEventId: concert.id,
      seatMapAreaId: areaId(1),
    });
    expect(data!["takenSeatIds"]).toEqual([second]);
    expect((await concert.left()).pools[1]).toBe(19);
  });
});

it("keeps the chosen seats for a link, and gives them to who takes it", async () => {
  const concert = await seated();
  const [a, b] = (await seatsOf(1)) as [string, string];
  const { token } = await office.colleague("owner", office.organizerId, {
    isShared: false,
  });
  await office.ask("setLimit", token, {
    input: { musicEventId: concert.id, ticketLimit: 4 },
  });
  const share = (seatIds: string[]) =>
    office.ask("share", token, {
      input: {
        offerId: concert.balcony,
        kind: "gift",
        label: "Noa",
        ticketCount: 2,
        seatIds,
      },
    });
  expect((await share([a])).field).toBe("seatIds");
  const made = await share([a, b]);
  const { code } = made.data!["shareOffer"] as { code: string };
  expect(await taken(concert)).toEqual([a, b]);
  expect((await share([a, b])).code).toBe("seatTaken");
  const guest = await office.guest();
  const got = await office.ask("take", guest, {
    input: { code, email: "noa@example.com" },
  });
  const { id } = got.data!["acceptTicketInvitation"] as { id: string };
  expect(seatsByName(await orderSeats(guest, id))).toEqual({
    Balcony: [a, b],
  });
});

describe("a ticket that a customer shares", () => {
  it("keeps its seat, which goes to the friend with the ticket", async () => {
    const concert = await seated();
    const [a] = (await seatsOf(1)) as [string];
    const ben = await office.guest();
    const { order } = await hold(ben, concert, [line(concert.balcony, a)]);
    await office.pay(ben, order!.id);
    const ticketId = (await office.ask("order", ben, { id: order!.id })).order!
      .orderedItem[0]!.tickets[0]!.id;
    const shared = await office.ask("shareTicket", ben, {
      input: { ticketId, kind: "paid", label: "Noa" },
    });
    const { code, invitation } = shared.data!["shareTicket"] as {
      code: string;
      invitation: { seats: { id: string }[] };
    };
    expect(invitation.seats).toEqual([{ id: a }]);
    const noa = await office.guest();
    const answer = await office.ask("take", noa, { input: { code } });
    const made = answer.data!["acceptTicketInvitation"] as { id: string };
    await office.pay(noa, made.id);
    const hers = await orderSeats(noa, made.id);
    expect(hers.orderedItem[0]!.tickets[0]!.seat).toEqual({ id: a });
    expect(await taken(concert)).toEqual([a]);
  });
});
