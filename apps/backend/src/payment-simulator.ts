/** What the guest chose that the simulated payment does (RFC-002). */
export type PaymentOutcome = "succeed" | "decline" | "loseAnswer";

/** What surely happened to a payment. Without an answer we don't know, and we ask again. */
export type PaymentResult = "paid" | "declined" | "cancelled";

/** Every call throws when there is no definite answer. */
export interface PaymentProvider {
  pay(payment: {
    id: string;
    amountInCents: number;
    priceCurrency: string;
    outcome: PaymentOutcome;
  }): Promise<PaymentResult>;
  /** What happened to a payment. One that never arrived is cancelled, so it can't pay later. */
  settle(id: string): Promise<PaymentResult>;
  refund(refund: {
    id: string;
    paymentId: string;
    amountInCents: number;
  }): Promise<"complete" | "failed">;
  /** Money to an organiser. The same ID gets the same answer. */
  payout(payout: {
    id: string;
    amountInCents: number;
    priceCurrency: string;
  }): Promise<"complete" | "failed">;
}

const results = ["paid", "declined", "cancelled"] as const;

/** Any other answer, such as a 409, says nothing about what happened. */
async function read<Status extends string>(
  response: Response,
  known: readonly Status[],
): Promise<Status> {
  if (!response.ok)
    throw new Error(`the payment simulator answered ${response.status}`);
  const { status } = (await response.json()) as { status?: unknown };
  const found = known.find((one) => one === status);
  if (!found) throw new Error("the payment simulator gave an unknown status");
  return found;
}

export function connectPaymentSimulator(
  url: string,
  { timeoutMs = 3000 } = {},
): PaymentProvider {
  const send = (method: string, path: string, body?: object) =>
    fetch(new URL(path, url), {
      method,
      signal: AbortSignal.timeout(timeoutMs),
      ...(body && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });

  return {
    pay: async ({ id, ...payment }) =>
      read(await send("PUT", `/payments/${id}`, payment), results),

    async settle(id) {
      const response = await send("GET", `/payments/${id}`);
      return read(
        response.status === 404
          ? await send("POST", `/payments/${id}/cancel`)
          : response,
        results,
      );
    },

    refund: async ({ id, ...refund }) =>
      read(await send("PUT", `/refunds/${id}`, refund), ["complete", "failed"]),

    payout: async ({ id, ...payout }) =>
      read(await send("PUT", `/payouts/${id}`, payout), ["complete", "failed"]),
  };
}
