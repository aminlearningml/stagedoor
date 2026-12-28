import type { Part, Status } from "../lib/system-status.ts";
import styles from "./status-list.module.css";

const words: Record<Status, string> = {
  works: "Works",
  broken: "Doesn't work",
  unknown: "Unknown",
};

/** One row per part. The words carry the meaning, so it doesn't depend on colour. */
export function StatusList({ parts }: { parts: Part[] }) {
  return (
    <ul className={styles.list}>
      {parts.map((part) => (
        <li key={part.label} className={styles.row}>
          <span>{part.label}</span>
          <strong className={styles[part.status]}>{words[part.status]}</strong>
        </li>
      ))}
    </ul>
  );
}
