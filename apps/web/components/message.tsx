import type { ReactNode } from "react";
import styles from "./message.module.css";

/** A quiet block that says what happened, and what to do next. */
export function Message({
  isAlert = false,
  children,
}: {
  /** It appears after something the visitor did, so a screen reader reads it at once. */
  isAlert?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.message} {...(isAlert && { role: "alert" })}>
      {children}
    </div>
  );
}
