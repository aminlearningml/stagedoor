import type { ReactNode } from "react";
import styles from "./table.module.css";

export interface TableRow {
  id: string;
  cells: ReactNode[];
}

/** Rows with the same fields. On a narrow screen each row is a card with its names. */
export function Table({
  label,
  columns,
  rows,
}: {
  label: string;
  /** An empty name is for a column with only buttons. */
  columns: string[];
  rows: TableRow[];
}) {
  return (
    <table aria-label={label} className={styles.table}>
      <thead className={styles.head}>
        <tr>
          {columns.map((column, index) => (
            <th key={index} className={styles.header}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className={styles.body}>
        {rows.map((row) => (
          <tr key={row.id} className={styles.row}>
            {row.cells.map((cell, index) => (
              <td key={index} className={styles.cell}>
                <span className={styles.label} aria-hidden="true">
                  {columns[index]}
                </span>
                <span>{cell}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
