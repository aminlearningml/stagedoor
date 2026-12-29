import type { ReactNode } from "react";
import styles from "./row-list.module.css";

export type Row = { value: ReactNode } & (
  | {
      label: string;
      /** Only needed when two rows have the same label. */
      id?: string;
    }
  // Such as a link.
  | { label: ReactNode; id: string }
);

/** A list of names, each with what belongs to it at the other end. */
export function RowList({ rows }: { rows: Row[] }) {
  return (
    <ul className={styles.list}>
      {rows.map((row) => (
        <li
          key={typeof row.label === "string" ? (row.id ?? row.label) : row.id}
          className={styles.row}
        >
          <span>{row.label}</span>
          {row.value}
        </li>
      ))}
    </ul>
  );
}
