import type {
  PaymentProvider,
  PaymentResult,
} from "../src/payment-simulator.ts";

/** A payment provider in memory, whose failures a test can choose. */
export function fakePayments() {
  const payments = new Map<string, PaymentResult>();
  const refunds = new Map<string, "complete" | "failed">();
  const fake = {
    payments,
    refunds,
    /** Nothing reaches it, and nothing comes back. */
    isDown: false,
    refundsFail: false,
    payoutsFail: false,
    /** What was asked to be paid to organisers, by ID. */
    payouts: new Map<
      string,
      { amountInCents: number; priceCurrency: string; status: string }
    >(),
    /** Runs before a payment is answered, such as to let time pass. */
    beforeAnswer: async () => {},
  };
  const reach = () => {
    if (fake.isDown) throw new Error("the provider is down");
  };
  const provider: PaymentProvider = {
    async pay({ id, outcome }) {
      reach();
      const result =
        payments.get(id) ?? (outcome === "decline" ? "declined" : "paid");
      payments.set(id, result);
      await fake.beforeAnswer();
      if (outcome === "loseAnswer") throw new Error("the answer is lost");
      return result;
    },
    async settle(id) {
      reach();
      const result = payments.get(id) ?? "cancelled";
      payments.set(id, result);
      return result;
    },
    async refund({ id }) {
      reach();
      const result =
        refunds.get(id) ?? (fake.refundsFail ? "failed" : "complete");
      refunds.set(id, result);
      return result;
    },
    async payout({ id, ...payout }) {
      reach();
      const status =
        fake.payouts.get(id)?.status ??
        (fake.payoutsFail ? "failed" : "complete");
      fake.payouts.set(id, { ...payout, status });
      return status as "complete" | "failed";
    },
  };
  return Object.assign(fake, provider);
}
