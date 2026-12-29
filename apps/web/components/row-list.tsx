import type { ReactNode } from "react";
import styles from "./row-list.module.css";

export type Row = {
  label: string;
  value: ReactNode;
  /** Only needed when two rows have the same label. */
  id?: string;
};

/** A list of names, each with what belongs to it at the other end. */
export function RowList({ rows }: { rows: Row[] }) {
  return (
    <ul className={styles.list}>
      {rows.map((row) => (
        <li key={row.id ?? row.label} className={styles.row}>
          <span>{row.label}</span>
          {row.value}
        </li>
      ))}
    </ul>
  );
}
