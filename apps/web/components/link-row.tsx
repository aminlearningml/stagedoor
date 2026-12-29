import type { ReactNode } from "react";
import styles from "./link-row.module.css";

/** Links or buttons next to each other. */
export function LinkRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
