import { fakeEmails } from "./fake-emails.ts";
import { fakePayments } from "./fake-payments.ts";

export const emailWebhookSecret = `whsec_${Buffer.from("a secret for the tests").toString("base64")}`;

/** Everything outside the backend that a server needs, for a test that isn't about it. */
export const fakeOutside = () => ({
  payments: fakePayments(),
  emails: fakeEmails(),
  emailWebhookSecret,
  sendSoon: async () => {},
  refundSoon: async () => {},
  changeSoon: async () => {},
});
