// A backend with its own database, and short ways to put tickets on sale and buy them.
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { connectDatabase } from "../src/database.ts";
import { writeId } from "../src/ids.ts";
import {
  addMusicEvents,
  addOffers,
  addPlaces,
} from "../src/modules/catalog/index.ts";
import { addOrganizations } from "../src/modules/identity/index.ts";
import { addStock, addStockPools } from "../src/modules/inventory/index.ts";
import { finishOrders } from "../src/modules/orders/index.ts";
import { createServer } from "../src/server.ts";
import { fakePayments } from "./fake-payments.ts";
import { freshDatabase } from "./fresh-database.ts";

const fields =
  "id orderStatus ticketCount total totalInCents priceCurrency expires isLate musicEvent { id name } orderedItem { name orderQuantity price tickets { id position ticketStatus } } payment { id paymentStatus refund { id refundStatus amount } }";
const knownQueries = {
  start: "mutation { startGuestSession { token } }",
  place: `mutation($input: PlaceOrderInput!) { placeOrder(input: $input) { ${fields} } }`,
  cancel: `mutation($input: CancelOrderInput!) { cancelOrder(input: $input) { ${fields} } }`,
  pay: `mutation($input: PayOrderInput!) { payOrder(input: $input) { ${fields} } }`,
  order: `query($id: ID!) { order(id: $id) { ${fields} } }`,
  open: `query($musicEventId: ID!) { openOrder(musicEventId: $musicEventId) { ${fields} } }`,
  orders: `query($first: Int, $after: String) { orders(first: $first, after: $after) { orders { ${fields} } nextCursor } }`,
};

export interface OrderAnswer {
  id: string;
  orderStatus: string;
  ticketCount: number;
  total: string;
  totalInCents: number;
  priceCurrency: string;
  expires: string;
  isLate: boolean;
  musicEvent: { id: string; name: string };
  orderedItem: {
    name: string;
    orderQuantity: number;
    price: string;
    tickets: { id: string; position: number; ticketStatus: string }[];
  }[];
  payment: {
    id: string;
    paymentStatus: string;
    refund: { id: string; refundStatus: string; amount: string } | null;
  } | null;
}

interface Answer {
  order: OrderAnswer | null;
  orders: { orders: OrderAnswer[]; nextCursor: string | null } | undefined;
  code: string | undefined;
}

type OfferRow = Parameters<typeof addOffers>[1][number];
type EventRow = Parameters<typeof addMusicEvents>[1][number];

const works = async () => {};

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

export async function openBoxOffice() {
  const fresh = await freshDatabase();
  const database = connectDatabase(fresh.url);
  const { db } = database;
  const sql = new pg.Client({ connectionString: fresh.url });
  await sql.connect();
  const payments = fakePayments();
  const app = await createServer({
    payments,
    appKey: "test-app-key",
    db,
    checks: {
      database: works,
      worker: works,
      paymentSimulator: works,
      emailSimulator: works,
    },
    knownQueries,
  });
  const server = app.listen(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/graphql`;

  const [organizerId] = await addOrganizations(db, [{ name: "Night Owls" }]);
  const [placeId] = await addPlaces(db, [
    {
      name: "The Hall",
      streetAddress: "Street 1",
      addressLocality: "Amsterdam",
      addressCountry: "NL",
      timeZone: "Europe/Amsterdam",
      maximumAttendeeCapacity: 1000,
    },
  ]);

  const available = async (table: string, musicEventId: string) =>
    (
      await sql.query<{ available: number }>(
        `select available from "${table}" where "musicEventId" = $1 order by id`,
        [musicEventId],
      )
    ).rows.map((row) => row.available);

  async function ask(
    id: keyof typeof knownQueries,
    token: string | undefined,
    variables: object = {},
  ): Promise<Answer> {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-app-key": "test-app-key",
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ id, variables }),
    });
    const { data, errors } = (await response.json()) as {
      data?: Record<string, unknown> | null;
      errors?: { extensions: { code: string } }[];
    };
    return {
      order: (data?.["placeOrder"] ??
        data?.["cancelOrder"] ??
        data?.["payOrder"] ??
        data?.["order"] ??
        data?.["openOrder"] ??
        null) as OrderAnswer | null,
      orders: data?.["orders"] as Answer["orders"],
      code: errors?.[0]?.extensions.code,
    };
  }

  return {
    url: fresh.url,
    api: url,
    db,
    sql,
    ask,
    payments,

    /** The work of every minute. */
    runJob: () => finishOrders(db, payments),

    /** Lets every open payment be older than a minute, so the job asks about it. */
    waitAMinute: () =>
      sql.query(
        `update "Payment" set "dateCreated" = "dateCreated" - interval '1 minute'`,
      ),

    async guest(): Promise<string> {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-app-key": "test-app-key",
        },
        body: '{"id":"start"}',
      });
      const body = (await response.json()) as {
        data: { startGuestSession: { token: string } };
      };
      return body.data.startGuestSession.token;
    },

    /** A concert with a ticket type for each number of places. They can share one pool. */
    async concert(
      places: number[],
      options: {
        shared?: number;
        offer?: Partial<OfferRow>;
        musicEvent?: Partial<EventRow>;
      } = {},
    ) {
      const [musicEventId] = (await addMusicEvents(db, [
        {
          organizerId: organizerId!,
          placeId: placeId!,
          name: "Paper Lanterns",
          startDate: inDays(30),
          datePublished: inDays(-1),
          eventStatus: "scheduled",
          ...options.musicEvent,
        },
      ])) as [string];
      const offerIds = await addOffers(
        db,
        places.map((_, index) => ({
          musicEventId,
          name: `Type ${index + 1}`,
          priceInCents: 1050 * (index + 1),
          priceCurrency: "EUR",
          validFrom: inDays(-1),
          offerStatus: "active" as const,
          ...options.offer,
        })),
      );
      const poolSizes = options.shared ? [options.shared] : places;
      const pools = await addStockPools(
        db,
        poolSizes.map((size) => ({
          musicEventId,
          name: "Places",
          capacity: size,
          available: size,
        })),
      );
      await addStock(
        db,
        places.map((size, index) => ({
          offerId: offerIds[index]!,
          musicEventId,
          stockPoolId: pools[options.shared ? 0 : index]!,
          capacity: size,
          available: size,
        })),
      );
      return {
        uuid: musicEventId,
        id: writeId("MusicEvent", musicEventId),
        offers: offerIds.map((id) => writeId("Offer", id)),
        /** What is left of each type, and of each pool. */
        async left() {
          return {
            types: await available("Stock", musicEventId),
            pools: await available("StockPool", musicEventId),
          };
        },
        /** Counters plus holds must always give the capacity again (RFC-002, section 6). */
        async mismatches() {
          const { rows } = await sql.query(
            `with held as (
               select i."stockId", sum(i.quantity)::int as quantity
               from "ReservationItem" i join "Reservation" r on r.id = i."reservationId"
               where r."reservationStatus" <> 'released' group by 1),
             perStock as (
               select s.*, coalesce(h.quantity, 0) as quantity
               from "Stock" s left join held h on h."stockId" = s.id
               where s."musicEventId" = $1)
             select 'type' as what, id from perStock where available + quantity <> capacity
             union all
             select 'pool', p.id from "StockPool" p
             join (select "stockPoolId", sum(quantity) as quantity from perStock group by 1) t
               on t."stockPoolId" = p.id
             where p.available + t.quantity <> p.capacity`,
            [musicEventId],
          );
          return rows;
        },
      };
    },

    place: (
      token: string | undefined,
      concert: { id: string; offers: string[] },
      quantities: number[],
      key: string = randomUUID(),
    ) =>
      ask("place", token, {
        input: {
          idempotencyKey: key,
          musicEventId: concert.id,
          orderedItem: quantities.flatMap((orderQuantity, index) =>
            orderQuantity === 0
              ? []
              : [{ offerId: concert.offers[index], orderQuantity }],
          ),
        },
      }),

    cancel: (token: string | undefined, orderId: string) =>
      ask("cancel", token, { input: { orderId } }),

    pay: (
      token: string | undefined,
      orderId: string,
      outcome = "succeed",
      email = "guest-7f3a@example.com",
    ) => ask("pay", token, { input: { orderId, outcome, email } }),

    /** Moves the end of every hold of this concert into the past, by so many minutes. */
    timeIsUp: (concert: { uuid: string }, minutesAgo = 0) =>
      sql.query(
        `update "Reservation" r set expires = now() - make_interval(mins => $2) from "Order" o
         where o.id = r."orderId" and o."musicEventId" = $1`,
        [concert.uuid, minutesAgo],
      ),

    async close() {
      server.close();
      await sql.end();
      await database.close();
      await fresh.drop();
    },
  };
}
