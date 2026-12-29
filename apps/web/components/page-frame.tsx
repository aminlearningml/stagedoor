import Link from "next/link";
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
        <Link href="/" className={styles.home}>
          <Logo />
        </Link>
      </header>
      <main>
        <h1>{title}</h1>
        <div className={styles.content}>{children}</div>
      </main>
    </div>
  );
}
