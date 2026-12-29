import type { ReactNode } from "react";
import styles from "./item-card.module.css";

/** Things of one kind below each other, such as tickets or accounts. */
export function ItemCards({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className={styles.cards}>
      {children}
    </ul>
  );
}

/** One of them: what it is, and at the other end its status or what you can do with it. */
export function ItemCard({
  name,
  detail,
  children,
}: {
  name: string;
  detail?: string | null;
  children?: ReactNode;
}) {
  return (
    <li className={styles.card}>
      <span className={styles.text}>
        <strong className={styles.name}>{name}</strong>{" "}
        {detail && <span className={styles.detail}>{detail}</span>}
      </span>
      {children}
    </li>
  );
}
