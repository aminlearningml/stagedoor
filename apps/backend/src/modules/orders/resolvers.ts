import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  MutationResolvers,
  Order,
  QueryResolvers,
} from "../../generated/graphql.ts";
import type { PaymentProvider } from "../../payment-simulator.ts";
import { readId, writeId } from "../../ids.ts";
import { findSessionUser } from "../identity/index.ts";
import { cancelOrder } from "./close-order.ts";
import { placeOrder } from "./place-order.ts";
import { payOrder } from "./pay-order.ts";
import { findOrders, hasId, isOlderThan, isUnpaidFor } from "./queries.ts";

const mostAtOnce = 50;

/** Every question and change about orders starts here: without a session, there is no answer. */
async function customerOf(db: Db, caller: Caller): Promise<string> {
  const userId =
    caller.sessionToken && (await findSessionUser(db, caller.sessionToken));
  if (!userId) throw refusal("unauthenticated", "There is no session");
  return userId;
}

export function orderQueries(
  db: Db,
): Pick<QueryResolvers, "order" | "openOrder" | "orders"> {
  return {
    // Null both for a wrong ID and for the order of someone else: they look the same.
    async order(_parent, { id }, caller) {
      const customerId = await customerOf(db, caller);
      const uuid = readId("Order", id);
      if (!uuid) return null;
      const [found] = await findOrders(db, customerId, {
        where: hasId(uuid),
        limit: 1,
      });
      return found ?? null;
    },

    async openOrder(_parent, { musicEventId }, caller) {
      const customerId = await customerOf(db, caller);
      const uuid = readId("MusicEvent", musicEventId);
      if (!uuid) return null;
      const [found] = await findOrders(db, customerId, {
        where: isUnpaidFor(uuid),
        limit: 1,
      });
      return found ?? null;
    },

    async orders(_parent, { first, after }, caller) {
      const customerId = await customerOf(db, caller);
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
): Pick<MutationResolvers, "placeOrder" | "cancelOrder" | "payOrder"> {
  const read = async (customerId: string, id: string): Promise<Order> => {
    const [found] = await findOrders(db, customerId, {
      where: hasId(id),
      limit: 1,
    });
    return found!;
  };
  return {
    async placeOrder(_parent, { input }, caller) {
      const customerId = await customerOf(db, caller);
      return read(customerId, await placeOrder(db, customerId, input));
    },

    async cancelOrder(_parent, { input }, caller) {
      const customerId = await customerOf(db, caller);
      const id = readId("Order", input.orderId);
      if (!id) throw refusal("notFound", "We can't find this order");
      await cancelOrder(db, customerId, id);
      return read(customerId, id);
    },

    async payOrder(_parent, { input }, caller) {
      const customerId = await customerOf(db, caller);
      const orderId = readId("Order", input.orderId);
      if (!orderId) throw refusal("notFound", "We can't find this order");
      await payOrder(db, provider, customerId, { ...input, orderId });
      return read(customerId, orderId);
    },
  };
}
