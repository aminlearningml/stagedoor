import type { ReactNode } from "react";
import styles from "./status.module.css";

export type Tone = "good" | "warning" | "bad" | "quiet";

const circle = "M2 8a6 6 0 1 0 12 0a6 6 0 1 0-12 0";

// An icon and a word, never colour alone.
const icons: Record<Tone, string> = {
  good: "M3 8.5l3.5 3.5L13 4.5",
  warning: `${circle}M8 4.5V8l2.5 1.5`,
  bad: `${circle}M5.5 5.5l5 5M10.5 5.5l-5 5`,
  quiet: `${circle}M8 7.5V11M8 5v.01`,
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
      {/* One piece, so that a sentence with a time in it wraps as a sentence. */}
      {typeof children === "string" ? children : <span>{children}</span>}
    </strong>
  );
}
