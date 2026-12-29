import { and, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type { PlaceOrderInput } from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { findSale } from "../catalog/index.ts";
import { holdTickets } from "../inventory/index.ts";
import { order, orderItem } from "./tables.ts";

const mostTickets = 10;

/** Saves an order and holds its tickets. A retry gets the ID of the order that exists. */
export async function placeOrder(
  db: Db,
  customerId: string,
  input: PlaceOrderInput,
): Promise<string> {
  const { idempotencyKey, musicEventId, items } = read(input);
  const requestHash = hashOf(musicEventId, items);
  const find = () => findByKey(db, customerId, idempotencyKey, requestHash);

  // The key first: a retry must find its order, also when the sale has ended since (ADR-004).
  const known = await find();
  if (known) return known;

  const sale = await findSale(db, musicEventId);
  if (!sale) throw refusal("notFound", "We can't find this concert");
  const chosen = items.map(({ offerId, orderQuantity }) => {
    const offer = sale.offers.find((one) => one.id === offerId);
    if (!offer) throw refusal("notFound", "We can't find this ticket type");
    if (!offer.isForSale)
      throw refusal("notForSale", "These tickets aren't on sale any more");
    return { ...offer, orderQuantity };
  });
  const [{ priceCurrency }] = chosen as [(typeof chosen)[number]];
  if (chosen.some((offer) => offer.priceCurrency !== priceCurrency))
    throw new Error(`${input.musicEventId} has prices in two currencies`);

  const placed = await db.transaction(async (transaction) => {
    const [added] = await transaction
      .insert(order)
      .values({
        customerId,
        organizerId: sale.organizerId,
        musicEventId,
        idempotencyKey,
        requestHash,
        ticketCount: sum(chosen.map((offer) => offer.orderQuantity)),
        totalInCents: sum(
          chosen.map((offer) => offer.priceInCents * offer.orderQuantity),
        ),
        priceCurrency,
      })
      // The key is known, or this guest has another unpaid order for this concert.
      .onConflictDoNothing()
      .returning({ id: order.id });
    if (!added) return undefined;
    const lines = await transaction
      .insert(orderItem)
      .values(
        chosen.map((offer) => ({
          orderId: added.id,
          offerId: offer.id,
          name: offer.name,
          orderQuantity: offer.orderQuantity,
          priceInCents: offer.priceInCents,
        })),
      )
      .returning();
    const isHeld = await holdTickets(
      transaction,
      added.id,
      lines.map((line) => ({
        orderItemId: line.id,
        offerId: line.offerId,
        quantity: line.orderQuantity,
      })),
    );
    // Undoes everything, also the key, so the guest can try again.
    if (!isHeld) throw refusal("soldOut", "Not enough tickets left");
    return added.id;
  });
  // Without this second look, a double click could get an error for its own order.
  const id = placed ?? (await find());
  if (!id)
    throw refusal(
      "alreadyHolding",
      "You already hold tickets for this concert",
    );
  return id;
}

interface Item {
  offerId: string;
  orderQuantity: number;
}

function read(input: PlaceOrderInput) {
  const { idempotencyKey } = input;
  if (!/^[\w-]{16,100}$/.test(idempotencyKey))
    throw refusal("invalidInput", "The key must have 16 to 100 characters");
  const musicEventId = readId("MusicEvent", input.musicEventId);
  if (!musicEventId) throw refusal("notFound", "We can't find this concert");
  const chosen = input.orderedItem;
  const count = sum(chosen.map((item) => item.orderQuantity));
  if (
    chosen.length === 0 ||
    chosen.some((item) => item.orderQuantity < 1) ||
    count > mostTickets
  )
    throw refusal("invalidInput", `Choose 1 to ${mostTickets} tickets`);
  const items = chosen.map((item): Item => {
    const offerId = readId("Offer", item.offerId);
    if (!offerId) throw refusal("notFound", "We can't find this ticket type");
    return { offerId, orderQuantity: item.orderQuantity };
  });
  if (new Set(items.map((item) => item.offerId)).size < items.length)
    throw refusal("invalidInput", "Name each ticket type once");
  return { idempotencyKey, musicEventId, items };
}

async function findByKey(
  db: Db,
  customerId: string,
  idempotencyKey: string,
  requestHash: string,
): Promise<string | undefined> {
  const [found] = await db
    .select({ id: order.id, requestHash: order.requestHash })
    .from(order)
    .where(
      and(
        eq(order.customerId, customerId),
        eq(order.idempotencyKey, idempotencyKey),
      ),
    );
  if (found && found.requestHash !== requestHash)
    throw refusal("keyReused", "This key belongs to another order");
  return found?.id;
}

// The same tickets in another order are the same request.
const hashOf = (musicEventId: string, items: Item[]): string =>
  createHash("sha256")
    .update(
      [
        musicEventId,
        ...items
          .map((item) => `${item.offerId} ${item.orderQuantity}`)
          .toSorted(),
      ].join("\n"),
    )
    .digest("hex");

const sum = (numbers: number[]): number =>
  numbers.reduce((total, one) => total + one, 0);
