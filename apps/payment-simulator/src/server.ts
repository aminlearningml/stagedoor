import express, { type ErrorRequestHandler, type Response } from "express";
import type { Payment, Payout, Refund, Store } from "./store.ts";

/** What the caller wants the simulation to do. A real provider has no such thing. */
const outcomes = ["succeed", "decline", "loseAnswer"];

export function createServer(store: Store) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));
  app.get("/health", (_request, response) => {
    response.send("ok");
  });

  // An ID that we don't accept is never received.
  app.param("id", (_request, response, next, id: string) => {
    if (/^[\w-]{1,100}$/.test(id)) next();
    else refuse(response, 400, "The ID is not valid");
  });

  /** Pays once per ID, however often it is sent. The same ID always gets the same answer. */
  app.put("/payments/:id", (request, response) => {
    const { id } = request.params;
    const { amountInCents, priceCurrency, outcome } = bodyOf(request.body);
    if (
      !isAmount(amountInCents) ||
      !isCurrency(priceCurrency) ||
      !outcomes.includes(outcome as string)
    ) {
      refuse(response, 400, "The payment is not valid");
      return;
    }
    const known = store.payment(id);
    if (known) {
      const isSame =
        known.amountInCents === null ||
        (known.amountInCents === amountInCents &&
          known.priceCurrency === priceCurrency);
      if (isSame) answer(response, known);
      else refuse(response, 409, "This ID belongs to another payment");
      return;
    }
    const payment = store.save({
      kind: "payment",
      id,
      status: outcome === "decline" ? "declined" : "paid",
      amountInCents,
      priceCurrency,
    });
    // The payment is made, but the caller never hears it. The connection stays open and silent.
    if (outcome !== "loseAnswer") answer(response, payment);
  });

  /** What happened to an ID. 404 means that we never received it. */
  app.get("/payments/:id", (request, response) => {
    const known = store.payment(request.params.id);
    if (known) answer(response, known);
    else refuse(response, 404, "Never received");
  });

  /** Makes sure that an ID we never received can't pay later. Changes nothing for a known ID. */
  app.post("/payments/:id/cancel", (request, response) => {
    const { id } = request.params;
    answer(
      response,
      store.payment(id) ??
        store.save({
          kind: "payment",
          id,
          status: "cancelled",
          amountInCents: null,
          priceCurrency: null,
        }),
    );
  });

  /** Refunds once per ID. It fails when there isn't that much left of the payment. */
  app.put("/refunds/:id", (request, response) => {
    const { id } = request.params;
    const { paymentId, amountInCents } = bodyOf(request.body);
    if (typeof paymentId !== "string" || !isAmount(amountInCents)) {
      refuse(response, 400, "The refund is not valid");
      return;
    }
    const known = store.refund(id);
    if (known) {
      if (
        known.paymentId === paymentId &&
        known.amountInCents === amountInCents
      )
        answer(response, known);
      else refuse(response, 409, "This ID belongs to another refund");
      return;
    }
    const payment = store.payment(paymentId);
    const left =
      payment?.status === "paid"
        ? (payment.amountInCents ?? 0) - store.refundedInCents(paymentId)
        : 0;
    answer(
      response,
      store.save({
        kind: "refund",
        id,
        paymentId,
        status: amountInCents <= left ? "complete" : "failed",
        amountInCents,
      }),
    );
  });

  /** Pays an organiser once per ID. */
  app.put("/payouts/:id", (request, response) => {
    const { id } = request.params;
    const { amountInCents, priceCurrency } = bodyOf(request.body);
    if (!isAmount(amountInCents) || !isCurrency(priceCurrency)) {
      refuse(response, 400, "The payout is not valid");
      return;
    }
    const known = store.payout(id);
    if (known) {
      if (
        known.amountInCents === amountInCents &&
        known.priceCurrency === priceCurrency
      )
        answer(response, known);
      else refuse(response, 409, "This ID belongs to another payout");
      return;
    }
    answer(
      response,
      store.save({
        kind: "payout",
        id,
        status: "complete",
        amountInCents,
        priceCurrency,
      }),
    );
  });

  app.use(requestError);
  return app;
}

const answer = (
  response: Response,
  { id, status, amountInCents }: Payment | Refund | Payout,
): void => {
  response.json({ id, status, amountInCents });
};

const refuse = (response: Response, status: number, message: string): void => {
  response.status(status).json({ message });
};

const bodyOf = (body: unknown) => (body ?? {}) as Record<string, unknown>;

const isAmount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;

const isCurrency = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Z]{3}$/.test(value);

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
  if (status >= 500)
    console.log(
      JSON.stringify({
        time: new Date().toISOString(),
        level: "error",
        message: "request failed",
        error: error instanceof Error ? error.stack : String(error),
      }),
    );
  refuse(
    response,
    status,
    status < 500 ? "The request is not valid" : "Something went wrong",
  );
};
