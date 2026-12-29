import Link from "next/link";
import type { ReactNode } from "react";
import { ConcertDrawing } from "./concert-drawing.tsx";
import styles from "./concert-card.module.css";

/** Concerts next to each other, as many as fit. */
export function ConcertCards({ children }: { children: ReactNode }) {
  return <ul className={styles.cards}>{children}</ul>;
}

/** One concert in a list. All of it leads to the concert. */
export function ConcertCard({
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
    <li>
      <Link href={href} className={styles.card}>
        <ConcertDrawing seed={seed} />
        <span className={styles.text}>
          <strong className={styles.name}>{name}</strong>
          {lines.map((line) => (
            <span key={line} className={styles.line}>
              {line}
            </span>
          ))}
        </span>
        <span className={styles.foot}>
          {price && <span className={styles.price}>{price}</span>}
          {label}
        </span>
      </Link>
    </li>
  );
}
