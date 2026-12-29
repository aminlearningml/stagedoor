import { graphql } from "../generated/index.ts";
import type {
  LinkedOrderQuery,
  OrderQuery,
  OrdersQuery,
  PayOrderInput,
  PlaceOrderInput,
  RequestRefundInput,
  ResendConfirmationInput,
} from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { asCustomer, asCustomerChange, asGuest } from "./session.ts";

// Never kept, not even for a moment: an order belongs to one customer.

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
        eventStatus
        startDate
        location {
          name
          addressLocality
          timeZone
        }
        organizer {
          name
        }
      }
      orderedItem {
        name
        orderQuantity
        originalPriceInCents
        discountInCents
        feeInCents
        seats {
          rowName
          seatNumber
        }
        tickets {
          id
          position
          ticketStatus
          isShareable
          invitation {
            id
            label
            invitationStatus
            expires
          }
          seat {
            rowName
            seatNumber
          }
        }
      }
      discountCode
      lastChange {
        kind
        previousStartDate
        previousLocation {
          name
        }
        refundDeadlineDate
      }
      refundOption
      refundRequests {
        id
        requestStatus
        amountInCents
        priceCurrency
        declineReason
        tickets {
          id
        }
      }
      payment {
        paymentStatus
        refunds {
          id
          refundStatus
          amountInCents
          priceCurrency
        }
      }
      confirmation {
        toRecipient
        messageStatus
        isResendable
      }
    }
  }
`);

const linked = graphql(`
  query LinkedOrder($id: ID!) {
    linkedOrder(id: $id) {
      orderStatus
      totalInCents
      priceCurrency
      musicEvent {
        id
        name
        eventStatus
        startDate
        location {
          name
          addressLocality
          timeZone
        }
        organizer {
          name
        }
      }
      orderedItem {
        name
        orderQuantity
        originalPriceInCents
        discountInCents
        feeInCents
        seats {
          rowName
          seatNumber
        }
        tickets {
          id
          position
          ticketStatus
          seat {
            rowName
            seatNumber
          }
        }
      }
      lastChange {
        kind
        previousStartDate
        previousLocation {
          name
        }
        refundDeadlineDate
      }
      refunds {
        id
        refundStatus
        amountInCents
        priceCurrency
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

const resend = graphql(`
  mutation ResendConfirmation($input: ResendConfirmationInput!) {
    resendConfirmation(input: $input) {
      id
    }
  }
`);

export type LinkedOrder = NonNullable<LinkedOrderQuery["linkedOrder"]>;
export type Order = NonNullable<OrderQuery["order"]>;
export type OrderPage = OrdersQuery["orders"];

/** Null when this visitor has no such order. */
export const findOrder = async (id: string): Promise<Order | null> =>
  (await asCustomer((token) => askBackend(one, { id }, { token })))?.order ??
  null;

/** What the link in an email shows. Null when the link doesn't work, whatever the reason. */
export const findLinkedOrder = async (
  id: string,
  linkCode: string,
): Promise<LinkedOrder | null> =>
  (await askBackend(linked, { id }, { linkCode })).linkedOrder ?? null;

export const findOrders = async (
  after: string | undefined,
): Promise<OrderPage> =>
  (
    await asCustomer((token) =>
      askBackend(list, { ...(after && { after }) }, { token }),
    )
  )?.orders ?? { orders: [], nextCursor: null };

/** How many orders the guest of this browser has, at most a page. More says "or more". */
export const countGuestOrders = async (): Promise<{
  count: number;
  hasMore: boolean;
}> => {
  const page = (await asGuest((token) => askBackend(list, {}, { token })))
    ?.orders;
  return { count: page?.orders.length ?? 0, hasMore: !!page?.nextCursor };
};

/** The ID of the unpaid order that this visitor has for a concert. */
export const findOpenOrder = async (
  musicEventId: string,
): Promise<string | null> =>
  (await asCustomer((token) => askBackend(open, { musicEventId }, { token })))
    ?.openOrder?.id ?? null;

const requestReturn = graphql(`
  mutation RequestRefund($input: RequestRefundInput!) {
    requestRefund(input: $input) {
      id
    }
  }
`);

const withdraw = graphql(`
  mutation WithdrawRefundRequest($input: WithdrawRefundRequestInput!) {
    withdrawRefundRequest(input: $input) {
      id
    }
  }
`);

export const placeOrder = async (input: PlaceOrderInput) =>
  (await askBackend(place, { input }, await asCustomerChange())).placeOrder;

export const cancelOrder = async (orderId: string): Promise<void> => {
  await askBackend(cancel, { input: { orderId } }, await asCustomerChange());
};

/** The order says afterwards what happened to the payment. */
export const payOrder = async (input: PayOrderInput): Promise<void> => {
  await askBackend(pay, { input }, await asCustomerChange());
};

export const resendConfirmation = async (
  input: ResendConfirmationInput,
): Promise<void> => {
  await askBackend(resend, { input }, await asCustomerChange());
};

export const requestRefund = async (
  input: RequestRefundInput,
): Promise<void> => {
  await askBackend(requestReturn, { input }, await asCustomerChange());
};

export const withdrawRefundRequest = async (
  refundRequestId: string,
): Promise<void> => {
  await askBackend(
    withdraw,
    { input: { refundRequestId } },
    await asCustomerChange(),
  );
};
