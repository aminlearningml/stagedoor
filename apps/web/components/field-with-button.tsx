import type { ReactNode } from "react";
import styles from "./field-with-button.module.css";

/** A field, or what came of it, with its button at the end of the same line. */
export function FieldWithButton({
  button,
  children,
}: {
  button: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.line}>
      <div className={styles.field}>{children}</div>
      {button}
    </div>
  );
}
