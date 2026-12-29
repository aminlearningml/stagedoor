import type { ReactNode } from "react";
import { Logo } from "./logo.tsx";
import styles from "./page-frame.module.css";

/** What every page has: the logo and a title. */
export function PageFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <header>
        <Logo />
      </header>
      <main>
        <h1>{title}</h1>
        <div className={styles.content}>{children}</div>
      </main>
    </div>
  );
}
