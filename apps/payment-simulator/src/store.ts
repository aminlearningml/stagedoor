import {
  closeSync,
  existsSync,
  fsyncSync,
  ftruncateSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";

export interface Payment {
  kind: "payment";
  id: string;
  status: "paid" | "declined" | "cancelled";
  /** Null for an ID that was cancelled before we received the payment. */
  amountInCents: number | null;
  priceCurrency: string | null;
}

export interface Refund {
  kind: "refund";
  id: string;
  paymentId: string;
  status: "complete" | "failed";
  amountInCents: number;
}

/**
 * Remembers what happened in a file, one line per payment or refund. After a restart it must
 * not say "never received" about a real payment (RFC-002).
 */
export interface Payout {
  kind: "payout";
  id: string;
  status: "complete";
  amountInCents: number;
  priceCurrency: string;
}

export function openStore(file: string) {
  const payments = new Map<string, Payment>();
  const refunds = new Map<string, Refund>();
  const payouts = new Map<string, Payout>();
  /** What went back of each payment, so that a new refund doesn't add up all old ones. */
  const refunded = new Map<string, number>();
  const remember = (row: Payment | Refund | Payout) => {
    if (row.kind === "payout") {
      payouts.set(row.id, row);
      return;
    }
    if (row.kind === "payment") {
      payments.set(row.id, row);
      return;
    }
    if (!refunds.has(row.id) && row.status === "complete")
      refunded.set(
        row.paymentId,
        (refunded.get(row.paymentId) ?? 0) + row.amountInCents,
      );
    refunds.set(row.id, row);
  };

  const saved = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
  // A line without its end was cut off by a crash. Nobody got an answer about it.
  let size = saved.lastIndexOf("\n") + 1;
  for (const line of saved.toString("utf8", 0, size).split("\n"))
    if (line) remember(JSON.parse(line) as Payment | Refund | Payout);

  const opened = openSync(file, "a");
  ftruncateSync(opened, size);

  return {
    payment: (id: string) => payments.get(id),
    refund: (id: string) => refunds.get(id),
    payout: (id: string) => payouts.get(id),

    refundedInCents: (paymentId: string): number =>
      refunded.get(paymentId) ?? 0,

    /** On the disk first, so we never answer with something that we could forget. */
    save<Row extends Payment | Refund | Payout>(row: Row): Row {
      const line = Buffer.from(`${JSON.stringify(row)}\n`);
      try {
        writeFileSync(opened, line); // All of it, or an error.
        fsyncSync(opened);
      } catch (error) {
        // Half a line would spoil the next one.
        ftruncateSync(opened, size);
        throw error;
      }
      size += line.length;
      remember(row);
      return row;
    },

    close: () => closeSync(opened),
  };
}

export type Store = ReturnType<typeof openStore>;
