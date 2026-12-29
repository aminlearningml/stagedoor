// Where the emails of an order go, and the one about a change of its concert.
import type { Db } from "../../database.ts";
import { findEmail } from "../identity/index.ts";
import {
  findConfirmations,
  saveOrderEmail,
  type SendSoon,
} from "../notifications/index.ts";

/** Where the confirmation went: the customer may have corrected the address since. */
export async function emailOf(
  db: Db,
  { id, customerId }: { id: string; customerId: string },
): Promise<string> {
  const confirmation = (await findConfirmations(db, [id])).get(id);
  return confirmation?.toRecipient ?? findEmail(db, customerId);
}

const templates = {
  cancelled: "musicEventCancelled",
  postponed: "musicEventPostponed",
  rescheduled: "musicEventMoved",
  placeChanged: "musicEventMoved",
} as const;

export async function tellAboutChange(
  db: Db,
  sendSoon: SendSoon,
  order: { id: string; customerId: string },
  change: { id: string; kind: keyof typeof templates },
): Promise<void> {
  await saveOrderEmail(db, sendSoon, {
    recipientUserId: order.customerId,
    template: templates[change.kind],
    subjectId: order.id,
    causeId: change.id,
    email: await emailOf(db, order),
  });
}
