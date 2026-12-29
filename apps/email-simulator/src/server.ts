import express, { type ErrorRequestHandler, type Response } from "express";
import { deliveryOf, isAddress } from "./delivery.ts";
import { logError } from "./log.ts";
import type { Email, Store } from "./store.ts";

const mostIds = 100;

export function createServer({
  store,
  onAccepted = () => {},
  now = Date.now,
}: {
  store: Store;
  /** Called after an email is saved, so its report doesn't wait for the next round. */
  onAccepted?: () => void;
  now?: () => number;
}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));
  app.get("/health", (_request, response) => {
    response.send("ok");
  });

  /** Accepts an email once per ID. The same ID again changes nothing. */
  app.put("/emails/:id", (request, response) => {
    const { id } = request.params;
    const { to, subject, html, text } = bodyOf(request.body);
    if (
      !/^[\w-]{1,100}$/.test(id) ||
      !isAddress(to) ||
      !isText(subject) ||
      /[\r\n]/.test(subject) ||
      !isText(html) ||
      !isText(text)
    ) {
      refuse(response, 400, "The email is not valid");
      return;
    }
    if (!store.email(id)) {
      const dateAccepted = new Date(now()).toISOString();
      store.save({ kind: "email", id, to, subject, html, text, dateAccepted });
      onAccepted();
    }
    response.json({ id, status: "accepted" });
  });

  /** The delivered emails among these IDs, in the same order. */
  app.get("/emails", (request, response) => {
    const ids = new URL(request.url, "http://localhost").searchParams.getAll(
      "id",
    );
    if (ids.length === 0 || ids.length > mostIds) {
      refuse(response, 400, `Ask for 1 to ${mostIds} IDs`);
      return;
    }
    const emails = [...new Set(ids)].flatMap((id): object[] => {
      const email = store.email(id);
      return email && isDelivered(email, now()) ? [shown(email)] : [];
    });
    response.json({ emails });
  });

  app.use(requestError);
  return app;
}

const isDelivered = (email: Email, now: number): boolean => {
  const { outcome, time } = deliveryOf(email);
  return outcome === "delivered" && time <= now;
};

const shown = (email: Email) => ({
  id: email.id,
  to: email.to,
  subject: email.subject,
  html: email.html,
  text: email.text,
  dateDelivered: new Date(deliveryOf(email).time).toISOString(),
});

const refuse = (response: Response, status: number, message: string): void => {
  response.status(status).json({ message });
};

const bodyOf = (body: unknown) => (body ?? {}) as Record<string, unknown>;

const isText = (value: unknown): value is string =>
  typeof value === "string" && value !== "";

/** Broken JSON, or a disk that is full. The answer never shows our code. */
const requestError: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  const status =
    error instanceof Error && "status" in error ? Number(error.status) : 500;
  // An error about the request carries what was sent, so we don't log that one.
  if (status >= 500) logError("request failed", error);
  refuse(
    response,
    status,
    status < 500 ? "The request is not valid" : "Something went wrong",
  );
};
