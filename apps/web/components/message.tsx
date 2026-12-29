import type { ReactNode } from "react";
import styles from "./message.module.css";

/** A quiet block that says what happened, and what to do next. */
export function Message({ children }: { children: ReactNode }) {
  return <div className={styles.message}>{children}</div>;
}
