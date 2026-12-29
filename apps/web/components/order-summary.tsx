import styles from "./order-summary.module.css";

export interface OrderLine {
  /** Such as "2 × Standing", or "Fee". */
  label: string;
  /** Such as which seats. */
  detail?: string | null;
  price: string;
}

/** What someone is about to hold, or holds, with the total. */
export function OrderSummary({
  lines,
  totalLabel,
  total,
}: {
  lines: OrderLine[];
  totalLabel: string;
  total: string;
}) {
  return (
    <div className={styles.summary}>
      <ul className={styles.lines}>
        {lines.map((line) => (
          <li key={line.label} className={styles.line}>
            <span>
              {line.label}
              {line.detail && (
                <>
                  {" "}
                  <span className={styles.detail}>{line.detail}</span>
                </>
              )}
            </span>
            <span>{line.price}</span>
          </li>
        ))}
      </ul>
      <p className={`${styles.line} ${styles.total}`}>
        <span>{totalLabel}</span>
        <span>{total}</span>
      </p>
    </div>
  );
}
