import type { ReactNode } from "react";
import styles from "./ticket-type.module.css";

export function TicketTypes({ children }: { children: ReactNode }) {
  return <ul className={styles.list}>{children}</ul>;
}

/** One ticket type with its price, and at the end the way to choose it. */
export function TicketTypeRow({
  name,
  price,
  oldPrice,
  detail,
  seats,
  label,
  children,
}: {
  name: string;
  price: string;
  /** The price without the discount code that someone uses. */
  oldPrice?: string | undefined;
  /** Such as the fee that is in the price. */
  detail?: string | undefined;
  /** For numbered seats: which ones are chosen. */
  seats?: string | undefined;
  label?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className={styles.row}>
      <span className={styles.text}>
        <strong className={styles.name}>{name}</strong>{" "}
        {label && <span className={styles.label}>{label}</span>}{" "}
        <span className={styles.price}>
          {oldPrice && (
            <>
              <s>{oldPrice}</s>{" "}
            </>
          )}
          {price}
        </span>{" "}
        {detail && <span className={styles.detail}>{detail}</span>}
        {seats && <span className={styles.seats}>{seats}</span>}
      </span>
      {children}
    </li>
  );
}
