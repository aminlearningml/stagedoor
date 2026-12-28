import type { ReactNode } from "react";
import styles from "./status.module.css";

export type Tone = "good" | "warning" | "bad" | "quiet";

// An icon and a word, never colour alone.
const icons: Record<Tone, string> = {
  good: "M3 8.5l3 3 7-7",
  warning: "M8 3v6M8 12v1",
  bad: "M4 4l8 8M12 4l-8 8",
  quiet: "M3 8h10",
};

export function Status({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <strong className={`${styles.status} ${styles[tone]}`}>
      <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
        <path d={icons[tone]} />
      </svg>
      {children}
    </strong>
  );
}
