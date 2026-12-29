import type { Db } from "../../database.ts";
import type { PaymentProvider } from "../../payment-simulator.ts";
import { expireLateOrders } from "./close-order.ts";
import { finishOpenPayments, finishRefunds } from "./pay-order.ts";

export { orderChanges, orderQueries } from "./resolvers.ts";

/** The work of every minute (RFC-002). It can run twice at once, or stop halfway. */
export async function finishOrders(
  db: Db,
  provider: PaymentProvider,
): Promise<void> {
  // Payments first: a late hold may turn out to be paid, and a late payment needs a refund.
  await finishOpenPayments(db, provider);
  await finishRefunds(db, provider);
  await expireLateOrders(db);
}
