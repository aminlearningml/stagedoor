import { writePasswordReset } from "./modules/identity/index.ts";
import type { WriteEmail } from "./modules/notifications/index.ts";
import { writeConfirmation } from "./modules/orders/index.ts";

/** Who writes which email: the module that knows what is in it. */
export function writeEmails(webUrl: string): WriteEmail {
  const confirmation = writeConfirmation(webUrl);
  const passwordReset = writePasswordReset(webUrl);
  return (transaction, subjectId, template) =>
    template === "passwordReset"
      ? passwordReset(transaction, subjectId)
      : confirmation(transaction, subjectId, template);
}
