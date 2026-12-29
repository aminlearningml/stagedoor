import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  MutationResolvers,
  Order,
  OrganizerMusicEventResolvers,
  QueryResolvers,
} from "../../generated/graphql.ts";
import type { PaymentProvider } from "../../payment-simulator.ts";
import { readId, writeId } from "../../ids.ts";
import {
  currentCustomer,
  currentDashboardUser,
  currentPlatformUser,
  findLinkUser,
  findPermissions,
} from "../identity/index.ts";
import type { SendSoon } from "../notifications/index.ts";
import { chooseEmail, findPlatformOrder } from "./accounts.ts";
import {
  findOrganizerRequest,
  findPlatformRequest,
} from "./organizer-queries.ts";
import {
  answerAsOrganizer,
  requestRefund,
  reviewRefundRequest,
  withdrawRefundRequest,
  type RefundSoon,
} from "./requests.ts";
import { cancelOrder } from "./close-order.ts";
import {
  createCode,
  findCodes,
  findDiscountedOffers,
  setCodePaused,
} from "./discount-codes.ts";
import { placeOrder } from "./place-order.ts";
import { payOrder } from "./pay-order.ts";
import { sendConfirmationAgain } from "./send-again.ts";
import { findOrders, hasId, isOlderThan, isUnpaidFor } from "./queries.ts";

const mostAtOnce = 50;

export function orderQueries(
  db: Db,
): Pick<
  QueryResolvers,
  | "discountedOffers"
  | "linkedOrder"
  | "order"
  | "openOrder"
  | "orders"
  | "platformOrder"
> {
  return {
    // Needs no session: a customer sees the price before they hold tickets.
    discountedOffers: (_parent, { musicEventId, code }) =>
      findDiscountedOffers(db, musicEventId, code),

    async platformOrder(_parent, { id }, caller) {
      await currentPlatformUser(db, caller, "Order.view");
      const uuid = readId("Order", id);
      return uuid ? findPlatformOrder(db, uuid) : null;
    },

    // Null both for a wrong ID and for the order of someone else: they look the same.
    async order(_parent, { id }, caller) {
      const { id: customerId } = await currentCustomer(db, caller);
      const uuid = readId("Order", id);
      if (!uuid) return null;
      const [found] = await findOrders(db, customerId, {
        where: hasId(uuid),
        limit: 1,
      });
      return found ?? null;
    },

    // Needs no session. Null for every link that doesn't work, whatever the reason.
    async linkedOrder(_parent, { id }, { linkCode }) {
      const uuid = readId("Order", id);
      const userId =
        uuid && linkCode && (await findLinkUser(db, uuid, linkCode));
      if (!userId) return null;
      const [found] = await findOrders(db, userId, {
        where: hasId(uuid),
        limit: 1,
      });
      if (!found) return null;
      // Named one by one, so that a new field of an order doesn't end up here by itself.
      return {
        id: found.id,
        orderStatus: found.orderStatus,
        musicEvent: found.musicEvent,
        orderedItem: found.orderedItem,
        ticketCount: found.ticketCount,
        totalInCents: found.totalInCents,
        total: found.total,
        priceCurrency: found.priceCurrency,
        lastChange: found.lastChange ?? null,
        refunds: found.payment?.refunds ?? [],
        refund: found.payment?.refund ?? null,
      };
    },

    async openOrder(_parent, { musicEventId }, caller) {
      const { id: customerId } = await currentCustomer(db, caller);
      const uuid = readId("MusicEvent", musicEventId);
      if (!uuid) return null;
      const [found] = await findOrders(db, customerId, {
        where: isUnpaidFor(uuid),
        limit: 1,
      });
      return found ?? null;
    },

    async orders(_parent, { first, after }, caller) {
      const { id: customerId } = await currentCustomer(db, caller);
      if (first < 1 || first > mostAtOnce)
        throw refusal("invalidInput", `first must be from 1 to ${mostAtOnce}`);
      const last = after == null ? undefined : readId("Order", after);
      if (after != null && !last)
        throw refusal("invalidInput", "Unknown cursor");
      // One more than asked for tells us whether there is a next page.
      const found = await findOrders(db, customerId, {
        where: last ? isOlderThan(last) : undefined,
        limit: first + 1,
      });
      const page = found.slice(0, first);
      const oldest = page.at(-1);
      return {
        orders: page,
        nextCursor:
          found.length > first && oldest ? writeId("Order", oldest.id) : null,
      };
    },
  };
}

export function orderChanges(
  db: Db,
  provider: PaymentProvider,
  sendSoon: SendSoon,
  refundSoon: RefundSoon,
): Pick<
  MutationResolvers,
  | "placeOrder"
  | "cancelOrder"
  | "payOrder"
  | "resendConfirmation"
  | "requestRefund"
  | "withdrawRefundRequest"
  | "acceptRefundRequest"
  | "declineRefundRequest"
  | "reviewRefundRequest"
  | "createDiscountCode"
  | "pauseDiscountCode"
  | "resumeDiscountCode"
> {
  const jobs = { sendSoon, refundSoon };
  const read = async (customerId: string, id: string): Promise<Order> => {
    const [found] = await findOrders(db, customerId, {
      where: hasId(id),
      limit: 1,
    });
    return found!;
  };
  return {
    createDiscountCode: (_parent, { input }, caller) =>
      createCode(db, caller, input),
    pauseDiscountCode: (_parent, { input }, caller) =>
      setCodePaused(db, caller, input.discountCodeId, true),
    resumeDiscountCode: (_parent, { input }, caller) =>
      setCodePaused(db, caller, input.discountCodeId, false),

    async requestRefund(_parent, { input }, caller) {
      const { id: customerId } = await currentCustomer(db, caller);
      return read(customerId, await requestRefund(db, jobs, customerId, input));
    },

    async withdrawRefundRequest(_parent, { input }, caller) {
      const { id: customerId } = await currentCustomer(db, caller);
      return read(
        customerId,
        await withdrawRefundRequest(db, customerId, input.refundRequestId),
      );
    },

    acceptRefundRequest: async (_parent, { input }, caller) =>
      findOrganizerRequest(
        db,
        await answerAsOrganizer(db, jobs, caller, {
          refundRequestId: input.refundRequestId,
        }),
        await currentDashboardUser(db, caller),
      ),

    declineRefundRequest: async (_parent, { input }, caller) =>
      findOrganizerRequest(
        db,
        await answerAsOrganizer(db, jobs, caller, input),
        await currentDashboardUser(db, caller),
      ),

    reviewRefundRequest: async (_parent, { input }, caller) =>
      findPlatformRequest(
        db,
        await reviewRefundRequest(db, jobs, caller, input),
      ),

    async placeOrder(_parent, { input }, caller) {
      const { id: customerId } = await currentCustomer(db, caller);
      return read(customerId, await placeOrder(db, customerId, input));
    },

    async cancelOrder(_parent, { input }, caller) {
      const { id: customerId } = await currentCustomer(db, caller);
      const id = readId("Order", input.orderId);
      if (!id) throw refusal("notFound", "We can't find this order");
      await cancelOrder(db, customerId, id);
      return read(customerId, id);
    },

    async payOrder(_parent, { input }, caller) {
      const customer = await currentCustomer(db, caller);
      const customerId = customer.id;
      const orderId = readId("Order", input.orderId);
      if (!orderId) throw refusal("notFound", "We can't find this order");
      await payOrder(db, provider, sendSoon, customerId, {
        orderId,
        outcome: input.outcome,
        email: chooseEmail(customer, input.email),
      });
      return read(customerId, orderId);
    },

    async resendConfirmation(_parent, { input }, caller) {
      const customer = await currentCustomer(db, caller);
      const customerId = customer.id;
      const orderId = readId("Order", input.orderId);
      if (!orderId) throw refusal("notFound", "We can't find this order");
      await sendConfirmationAgain(db, sendSoon, customerId, {
        orderId,
        email: chooseEmail(customer, input.email),
      });
      return read(customerId, orderId);
    },
  };
}

/** The codes of a concert: only for who may change them, or sees its income. */
export const codeFields = (
  db: Db,
): Pick<OrganizerMusicEventResolvers, "discountCodes"> => ({
  async discountCodes(concert, _input, caller) {
    const userId = await currentDashboardUser(db, caller);
    const permissions = await findPermissions(db, userId, concert.organizer.id);
    return permissions?.has("DiscountCode.edit") ||
      permissions?.has("MusicEvent.viewIncome")
      ? findCodes(db, concert.id)
      : null;
  },
});
