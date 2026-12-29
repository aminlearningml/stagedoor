import { eq, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { releaseHold } from "../inventory/index.ts";
import { discountCode, order } from "./tables.ts";

/**
 * Lets go of the hold of an unpaid order, and gives back the use of its discount code. In the
 * caller's transaction, after the lock on the order. The code is locked before the counters,
 * as when an order is placed: otherwise two purchases could wait for each other forever.
 */
export async function releaseOrder(
  db: Db,
  orderId: string,
  options?: { ifLateForMinutes?: number },
): Promise<boolean> {
  const [found] = await db
    .select({ codeId: order.discountCodeId })
    .from(order)
    .where(eq(order.id, orderId));
  const ofCode = found?.codeId ? eq(discountCode.id, found.codeId) : undefined;
  if (ofCode)
    await db
      .select({ id: discountCode.id })
      .from(discountCode)
      .where(ofCode)
      .for("update");
  if (!(await releaseHold(db, orderId, options))) return false;
  if (ofCode)
    await db
      .update(discountCode)
      .set({ uses: sql`${discountCode.uses} - 1` })
      .where(ofCode);
  return true;
}
