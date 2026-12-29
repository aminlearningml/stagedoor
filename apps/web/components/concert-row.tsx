import Link from "next/link";
import type { ReactNode } from "react";
import { ConcertDrawing } from "./concert-drawing.tsx";
import styles from "./concert-row.module.css";

/** A list of concerts. */
export function ConcertList({ children }: { children: ReactNode }) {
  return <ul className={styles.list}>{children}</ul>;
}

/** One concert in a list. All of it leads to the concert. */
export function ConcertRow({
  href,
  seed,
  name,
  lines,
  label,
  price,
}: {
  href: string;
  seed: string;
  name: string;
  lines: string[];
  label?: ReactNode;
  price?: string;
}) {
  return (
    <li className={styles.item}>
      <Link href={href} className={styles.row}>
        <span className={styles.picture}>
          <ConcertDrawing seed={seed} />
        </span>
        <span className={styles.text}>
          <strong className={styles.name}>{name}</strong>
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
          {label}
          {price && <span className={styles.price}>{price}</span>}
        </span>
      </Link>
    </li>
  );
}
