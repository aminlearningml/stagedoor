import type { ReactNode } from "react";
import { ConcertDrawing } from "./concert-drawing.tsx";
import styles from "./search-hero.module.css";

/** The dark block on top of the front page, with its title and the search. */
export function SearchHero({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    // Always dark, so what is inside takes its colours for the dark.
    <div data-theme="dark" className={`${styles.hero} ${styles.dark}`}>
      <div className={styles.inside}>
        <div className={styles.text}>
          <h1 className={styles.title}>{title}</h1>
          {children}
        </div>
        <div className={styles.picture}>
          <ConcertDrawing seed="Marlowe Vance" size="banner" />
        </div>
      </div>
    </div>
  );
}
