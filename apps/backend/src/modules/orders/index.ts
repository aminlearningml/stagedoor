import type { Db } from "../../database.ts";
import type { PaymentProvider } from "../../payment-simulator.ts";
import type { SendSoon } from "../notifications/index.ts";
import { expireLateOrders } from "./close-order.ts";
import { expireLateInvitations } from "./invitation-jobs.ts";
import { finishOpenPayments } from "./pay-order.ts";

export { addGuestOrders } from "./accounts.ts";
export { findConcertsWithOpenRequests } from "./requests.ts";
export { writeConfirmation } from "./confirmation-email.ts";
export { writeOrderEmail } from "./order-emails.ts";
export { writeShareEmail } from "./share-emails.ts";
export { finishRefunds } from "./refunds.ts";
export { handleChange, handleChanges } from "./event-changes.ts";
export type { RefundSoon } from "./requests.ts";
export { codeFields, orderChanges, orderQueries } from "./resolvers.ts";
export {
  invitationChanges,
  invitationFields,
  invitationQueries,
  ticketFields,
} from "./invitations.ts";
export { salesQueries } from "./organizer-queries.ts";

/** The work of every minute (RFC-002). It can run twice at once, or stop halfway. */
export async function finishOrders(
  db: Db,
  provider: PaymentProvider,
  sendSoon: SendSoon,
): Promise<void> {
  // Payments first: a late hold may turn out to be paid, and a late payment needs a refund.
  await finishOpenPayments(db, provider, sendSoon);
  await expireLateOrders(db);
  await expireLateInvitations(db);
}
