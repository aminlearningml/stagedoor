import type { ReactNode } from "react";
import styles from "./columns.module.css";

/** Two or more parts next to each other, and below each other on a phone. */
export function Columns({ children }: { children: ReactNode }) {
  return <div className={styles.columns}>{children}</div>;
}

export function Column({
  isMain = false,
  children,
}: {
  /** Takes all the room that the others don't need. */
  isMain?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.column} ${isMain ? styles.main : ""}`}>
      {children}
    </div>
  );
}
