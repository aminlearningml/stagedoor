import styles from "./order-summary.module.css";

export interface OrderLine {
  ticketType: string;
  quantity: number;
  /** For all tickets of this line together. */
  price: string;
}

/** What someone is about to hold, or holds, with the total. */
export function OrderSummary({
  lines,
  total,
}: {
  lines: OrderLine[];
  total: string;
}) {
  return (
    <div className={styles.summary}>
      <ul className={styles.lines}>
        {lines.map((line) => (
          <li key={line.ticketType} className={styles.line}>
            <span>
              {line.quantity} × {line.ticketType}
            </span>
            <span>{line.price}</span>
          </li>
        ))}
      </ul>
      <p className={`${styles.line} ${styles.total}`}>
        <span>Total</span>
        <span>{total}</span>
      </p>
    </div>
  );
}
