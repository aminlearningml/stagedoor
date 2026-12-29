import type { ReactNode } from "react";
import styles from "./columns.module.css";

/** Two or more parts next to each other, and below each other on a phone. */
export function Columns({ children }: { children: ReactNode }) {
  return <div className={styles.columns}>{children}</div>;
}

export function Column({ children }: { children: ReactNode }) {
  return <div className={styles.column}>{children}</div>;
}
