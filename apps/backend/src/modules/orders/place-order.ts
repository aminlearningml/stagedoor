import { and, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Db } from "../../database.ts";
import { refusal, wrongField } from "../../errors.ts";
import type { PlaceOrderInput } from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { findSale, findSeats } from "../catalog/index.ts";
import { holdTickets } from "../inventory/index.ts";
import { normalCode, takeCode } from "./discount-codes.ts";
import { order, orderItem } from "./tables.ts";

const mostTickets = 10;

/** Saves an order and holds its tickets. A retry gets the ID of the order that exists. */
export async function placeOrder(
  db: Db,
  customerId: string,
  input: PlaceOrderInput,
): Promise<string> {
  const { idempotencyKey, musicEventId, items, code } = read(input);
  const requestHash = hashOf(musicEventId, items, code);
  const find = () => findByKey(db, customerId, idempotencyKey, requestHash);

  // The key first: a retry must find its order, also when the sale has ended since (ADR-004).
  const known = await find();
  if (known) return known;

  const sale = await findSale(db, musicEventId);
  if (!sale) throw refusal("notFound", "We can't find this concert");
  const chosen = items.map(({ offerId, orderQuantity, seatIds }) => {
    const offer = sale.offers.find((one) => one.id === offerId);
    if (!offer) throw refusal("notFound", "We can't find this ticket type");
    if (!offer.isForSale)
      throw refusal("notForSale", "These tickets aren't on sale any more");
    return { ...offer, orderQuantity, seatIds };
  });
  await checkSeats(db, chosen);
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
        musicEventVersion: sale.version,
        toldMusicEventVersion: sale.version,
        idempotencyKey,
        requestHash,
        ticketCount: sum(chosen.map((offer) => offer.orderQuantity)),
        // Known after the code: the lock on the order comes first.
        totalInCents: 0,
        priceCurrency,
      })
      // The key is known, or this guest has another unpaid order for this concert.
      .onConflictDoNothing()
      .returning({ id: order.id });
    if (!added) return undefined;
    const discount =
      code === null
        ? undefined
        : await takeCode(transaction, musicEventId, code);
    const priced = chosen.map((offer) => ({
      ...offer,
      ...sale.pricing.ticket(
        { id: musicEventId, isPublished: true },
        offer,
        discount,
      ),
    }));
    await transaction
      .update(order)
      .set({
        discountCodeId: discount?.id ?? null,
        totalInCents: sum(
          priced.map((line) => line.totalInCents * line.orderQuantity),
        ),
      })
      .where(eq(order.id, added.id));
    const lines = await transaction
      .insert(orderItem)
      .values(
        priced.map((offer) => ({
          discountInCents: offer.discountInCents,
          feeInCents: offer.feeInCents,
          orderId: added.id,
          offerId: offer.id,
          name: offer.name,
          orderQuantity: offer.orderQuantity,
          priceInCents: offer.priceInCents,
        })),
      )
      .returning();
    const no = await holdTickets(
      transaction,
      { orderId: added.id },
      musicEventId,
      lines.map((line) => ({
        orderItemId: line.id,
        offerId: line.offerId,
        quantity: line.orderQuantity,
        discountInCents: line.discountInCents,
        seatIds: chosen.find((one) => one.id === line.offerId)!.seatIds,
      })),
    );
    // Undoes everything, also the key, so the guest can try again.
    if (no === "seatTaken")
      throw refusal("seatTaken", "Someone else has one of these seats");
    if (no === "stopped")
      throw refusal("notForSale", "These tickets aren't on sale any more");
    if (no) throw refusal("soldOut", "Not enough tickets left");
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
  seatIds: string[];
}

/** For a seated area: as many different seats of it as tickets. Otherwise none (RFC-006). */
export async function checkSeats(
  db: Db,
  lines: (Pick<Item, "orderQuantity" | "seatIds"> & {
    seatedAreaId: string | null;
  })[],
  fieldOf = (line: number) => `orderedItem.${line}.seatIds`,
): Promise<void> {
  const seats = await findSeats(
    db,
    lines.flatMap((line) => line.seatIds),
  );
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const field = fieldOf(index);
    if (!line.seatedAreaId) {
      if (line.seatIds.length > 0)
        throw wrongField(field, "These tickets have no numbered seats");
      continue;
    }
    if (line.seatIds.length !== line.orderQuantity)
      throw wrongField(field, "Choose one seat for each ticket");
    for (const [position, id] of line.seatIds.entries()) {
      const found = seats.find((one) => one.id === id);
      if (found?.seatMapAreaId !== line.seatedAreaId)
        throw wrongField(
          `${field}.${position}`,
          "This seat isn't in the area of this ticket type",
        );
      // Also across lines: two ticket types can share an area.
      if (seen.has(id))
        throw wrongField(`${field}.${position}`, "Choose each seat once");
      seen.add(id);
    }
  }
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
  const items = chosen.map((item, index): Item => {
    const offerId = readId("Offer", item.offerId);
    if (!offerId) throw refusal("notFound", "We can't find this ticket type");
    const field = `orderedItem.${index}.seatIds`;
    const sent = item.seatIds ?? [];
    if (sent.length > mostTickets)
      throw wrongField(field, "Choose one seat for each ticket");
    const seatIds = sent.map((id, position) => {
      const seatId = readId("Seat", id);
      if (!seatId)
        throw wrongField(`${field}.${position}`, "We can't find this seat");
      return seatId;
    });
    return { offerId, orderQuantity: item.orderQuantity, seatIds };
  });
  if (new Set(items.map((item) => item.offerId)).size < items.length)
    throw refusal("invalidInput", "Name each ticket type once");
  const code =
    input.discountCode == null ? null : normalCode(input.discountCode);
  return { idempotencyKey, musicEventId, items, code };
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
const hashOf = (
  musicEventId: string,
  items: Item[],
  code: string | null,
): string =>
  createHash("sha256")
    .update(
      [
        musicEventId,
        ...items
          // Seats only when there are any, so the hashes of old orders stay true.
          .map((item) =>
            [item.offerId, item.orderQuantity, ...item.seatIds.toSorted()].join(
              " ",
            ),
          )
          .toSorted(),
        // Only when there is one, for the same reason.
        ...(code === null ? [] : [`code ${code}`]),
      ].join("\n"),
    )
    .digest("hex");

const sum = (numbers: number[]): number =>
  numbers.reduce((total, one) => total + one, 0);
