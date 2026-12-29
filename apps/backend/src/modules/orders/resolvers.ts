import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  MutationResolvers,
  Order,
  QueryResolvers,
} from "../../generated/graphql.ts";
import type { PaymentProvider } from "../../payment-simulator.ts";
import { readId, writeId } from "../../ids.ts";
import { currentGuest, findLinkUser } from "../identity/index.ts";
import type { SendSoon } from "../notifications/index.ts";
import { cancelOrder } from "./close-order.ts";
import { placeOrder } from "./place-order.ts";
import { payOrder } from "./pay-order.ts";
import { sendConfirmationAgain } from "./send-again.ts";
import { findOrders, hasId, isOlderThan, isUnpaidFor } from "./queries.ts";

const mostAtOnce = 50;

export function orderQueries(
  db: Db,
): Pick<QueryResolvers, "linkedOrder" | "order" | "openOrder" | "orders"> {
  return {
    // Null both for a wrong ID and for the order of someone else: they look the same.
    async order(_parent, { id }, caller) {
      const customerId = await currentGuest(db, caller);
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
        refund: found.payment?.refund ?? null,
      };
    },

    async openOrder(_parent, { musicEventId }, caller) {
      const customerId = await currentGuest(db, caller);
      const uuid = readId("MusicEvent", musicEventId);
      if (!uuid) return null;
      const [found] = await findOrders(db, customerId, {
        where: isUnpaidFor(uuid),
        limit: 1,
      });
      return found ?? null;
    },

    async orders(_parent, { first, after }, caller) {
      const customerId = await currentGuest(db, caller);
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
): Pick<
  MutationResolvers,
  "placeOrder" | "cancelOrder" | "payOrder" | "resendConfirmation"
> {
  const read = async (customerId: string, id: string): Promise<Order> => {
    const [found] = await findOrders(db, customerId, {
      where: hasId(id),
      limit: 1,
    });
    return found!;
  };
  return {
    async placeOrder(_parent, { input }, caller) {
      const customerId = await currentGuest(db, caller);
      return read(customerId, await placeOrder(db, customerId, input));
    },

    async cancelOrder(_parent, { input }, caller) {
      const customerId = await currentGuest(db, caller);
      const id = readId("Order", input.orderId);
      if (!id) throw refusal("notFound", "We can't find this order");
      await cancelOrder(db, customerId, id);
      return read(customerId, id);
    },

    async payOrder(_parent, { input }, caller) {
      const customerId = await currentGuest(db, caller);
      const orderId = readId("Order", input.orderId);
      if (!orderId) throw refusal("notFound", "We can't find this order");
      await payOrder(db, provider, sendSoon, customerId, { ...input, orderId });
      return read(customerId, orderId);
    },

    async resendConfirmation(_parent, { input }, caller) {
      const customerId = await currentGuest(db, caller);
      const orderId = readId("Order", input.orderId);
      if (!orderId) throw refusal("notFound", "We can't find this order");
      await sendConfirmationAgain(db, sendSoon, customerId, {
        orderId,
        email: input.email,
      });
      return read(customerId, orderId);
    },
  };
}
