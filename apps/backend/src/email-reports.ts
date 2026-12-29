import express, { type RequestHandler } from "express";
import { Webhook, WebhookVerificationError } from "standardwebhooks";
import type { Db } from "./database.ts";
import { receiveReport } from "./modules/notifications/index.ts";

const outcomes: Record<string, "delivered" | "bounced" | undefined> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
};

/** Takes the reports of the email simulator. The signature proves that they are real (ADR-006). */
export function emailReports(db: Db, secret: string): RequestHandler[] {
  const webhook = new Webhook(secret);
  return [
    // The signature is about the exact bytes, so nothing may read them as JSON first.
    express.raw({ type: () => true, limit: "10kb" }),
    async (request, response) => {
      const body = Buffer.isBuffer(request.body)
        ? request.body
        : Buffer.alloc(0);
      const reportId = request.get("webhook-id") ?? "";
      try {
        // It also refuses a report that is more than 5 minutes old.
        webhook.verify(
          body,
          {
            "webhook-id": reportId,
            "webhook-timestamp": request.get("webhook-timestamp") ?? "",
            "webhook-signature": request.get("webhook-signature") ?? "",
          },
          { jsonParse: false },
        );
      } catch (error) {
        if (!(error instanceof WebhookVerificationError)) throw error;
        response.status(401).json({ message: "The signature is not valid" });
        return;
      }
      const { type, data } = JSON.parse(body.toString("utf8")) as {
        type: string;
        data: { emailId: string };
      };
      const outcome = Object.hasOwn(outcomes, type)
        ? outcomes[type]
        : undefined;
      // Also a yes for what we don't know, or the simulator would send it for a day.
      if (outcome)
        await receiveReport(db, { reportId, emailId: data.emailId, outcome });
      response.status(204).end();
    },
  ];
}
