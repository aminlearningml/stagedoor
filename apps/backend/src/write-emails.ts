import { writePasswordReset } from "./modules/identity/index.ts";
import type { WriteEmail } from "./modules/notifications/index.ts";
import {
  writeConfirmation,
  writeOrderEmail,
  writeShareEmail,
} from "./modules/orders/index.ts";

/** Who writes which email: the module that knows what is in it. */
export function writeEmails(webUrl: string): WriteEmail {
  const confirmation = writeConfirmation(webUrl);
  const passwordReset = writePasswordReset(webUrl);
  const aboutOrder = writeOrderEmail(webUrl);
  const aboutShare = writeShareEmail(webUrl);
  return (transaction, subjectId, template, causeId) => {
    const write =
      template === "passwordReset"
        ? passwordReset
        : template === "orderPaid"
          ? confirmation
          : template === "ticketShared" || template === "giftRefunded"
            ? aboutShare
            : aboutOrder;
    return write(transaction, subjectId, template, causeId);
  };
}
