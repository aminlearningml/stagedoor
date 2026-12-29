// What Orders does with accounts (RFC-005).
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { wrongField } from "../../errors.ts";
import type { PlatformOrder } from "../../generated/graphql.ts";
import {
  checkEmail,
  findAnyEmail,
  findPlatformAccount,
} from "../identity/index.ts";
import { findAnyOrder } from "./queries.ts";
import { order } from "./tables.ts";

/** After a yes at sign-up: all orders of this guest are also in the account. */
export async function addGuestOrders(
  db: Db,
  guestId: string,
  accountId: string,
): Promise<void> {
  await db
    .update(order)
    .set({ accountId })
    .where(and(eq(order.customerId, guestId), isNull(order.accountId)));
}

/** A guest says where the email goes. With an account it is always the account's address. */
export function chooseEmail(
  customer: { accountEmail: string | null },
  email: string | null | undefined,
): string {
  if (customer.accountEmail !== null) {
    if (email != null)
      throw wrongField("email", "We use the address of your account");
    return customer.accountEmail;
  }
  if (email == null) throw wrongField("email", "Give an email address");
  checkEmail(email);
  return email;
}

/** An order as support and admin see it. */
export async function findPlatformOrder(
  db: Db,
  id: string,
): Promise<PlatformOrder | null> {
  const [row] = await db
    .select({ customerId: order.customerId, accountId: order.accountId })
    .from(order)
    .where(eq(order.id, id));
  const found = row && (await findAnyOrder(db, id));
  if (!found) return null;
  const customer = await findPlatformAccount(db, { userId: row.customerId });
  const account = row.accountId
    ? await findPlatformAccount(db, { userId: row.accountId })
    : customer;
  return {
    order: found,
    customerEmail: customer?.email ?? (await findAnyEmail(db, row.customerId)),
    account: account ?? null,
  };
}
