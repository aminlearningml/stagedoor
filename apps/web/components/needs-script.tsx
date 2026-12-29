import type { ReactNode } from "react";
import styles from "./needs-script.module.css";

/** Shows something that only works with scripts. Without them, it shows the other words. */
export function NeedsScript({
  otherwise,
  children,
}: {
  otherwise?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className={styles.needsScript}>{children}</div>
      {otherwise && <div className={styles.otherwise}>{otherwise}</div>}
    </>
  );
}
