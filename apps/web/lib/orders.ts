import { graphql } from "../generated/index.ts";
import type {
  OrderQuery,
  OrdersQuery,
  PayOrderInput,
  PlaceOrderInput,
} from "../generated/graphql.ts";
import { askBackend, BackendRefused } from "./backend.ts";
import { sessionToken } from "./session.ts";

// Never kept, not even for a moment: an order belongs to one visitor.

const one = graphql(`
  query Order($id: ID!) {
    order(id: $id) {
      id
      orderStatus
      expires
      isLate
      totalInCents
      priceCurrency
      musicEvent {
        id
        name
      }
      orderedItem {
        name
        orderQuantity
        priceInCents
        tickets {
          id
          position
        }
      }
      payment {
        paymentStatus
        refund {
          refundStatus
          amountInCents
          priceCurrency
        }
      }
    }
  }
`);

const list = graphql(`
  query Orders($after: String) {
    orders(after: $after) {
      orders {
        id
        orderStatus
        ticketCount
        totalInCents
        priceCurrency
        payment {
          paymentStatus
        }
        musicEvent {
          id
          name
          eventStatus
          startDate
          location {
            timeZone
          }
        }
      }
      nextCursor
    }
  }
`);

const open = graphql(`
  query OpenOrder($musicEventId: ID!) {
    openOrder(musicEventId: $musicEventId) {
      id
    }
  }
`);

const place = graphql(`
  mutation PlaceOrder($input: PlaceOrderInput!) {
    placeOrder(input: $input) {
      id
      orderStatus
    }
  }
`);

const cancel = graphql(`
  mutation CancelOrder($input: CancelOrderInput!) {
    cancelOrder(input: $input) {
      id
    }
  }
`);

const pay = graphql(`
  mutation PayOrder($input: PayOrderInput!) {
    payOrder(input: $input) {
      id
    }
  }
`);

export type Order = NonNullable<OrderQuery["order"]>;
export type OrderPage = OrdersQuery["orders"];

/** Asks as this visitor. Someone without a session, or with an old one, has no orders. */
async function asVisitor<Answer>(
  ask: (token: string) => Promise<Answer>,
): Promise<Answer | null> {
  const token = await sessionToken();
  if (!token) return null;
  try {
    return await ask(token);
  } catch (error) {
    if (error instanceof BackendRefused && error.code === "unauthenticated")
      return null;
    throw error;
  }
}

/** Null when this visitor has no such order. */
export const findOrder = async (id: string): Promise<Order | null> =>
  (await asVisitor((token) => askBackend(one, { id }, { token })))?.order ??
  null;

export const findOrders = async (
  after: string | undefined,
): Promise<OrderPage> =>
  (
    await asVisitor((token) =>
      askBackend(list, { ...(after && { after }) }, { token }),
    )
  )?.orders ?? { orders: [], nextCursor: null };

/** The ID of the unpaid order that this visitor has for a concert. */
export const findOpenOrder = async (
  musicEventId: string,
): Promise<string | null> =>
  (await asVisitor((token) => askBackend(open, { musicEventId }, { token })))
    ?.openOrder?.id ?? null;

const asChange = async () => {
  const token = await sessionToken();
  return { isChange: true, ...(token && { token }) };
};

export const placeOrder = async (input: PlaceOrderInput) =>
  (await askBackend(place, { input }, await asChange())).placeOrder;

export const cancelOrder = async (orderId: string): Promise<void> => {
  await askBackend(cancel, { input: { orderId } }, await asChange());
};

/** The order says afterwards what happened to the payment. */
export const payOrder = async (input: PayOrderInput): Promise<void> => {
  await askBackend(pay, { input }, await asChange());
};
