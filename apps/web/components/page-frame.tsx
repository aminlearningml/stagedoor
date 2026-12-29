import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo.tsx";
import { TextLink } from "./text-link.tsx";
import styles from "./page-frame.module.css";

/** What every page has: the logo, the way to your orders and emails, and a title. */
export function PageFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <header className={styles.header}>
        <Link href="/" className={styles.home}>
          <Logo />
        </Link>
        <nav aria-label="Yours" className={styles.links}>
          <TextLink href="/orders">My orders</TextLink>
          <TextLink href="/inbox">Demo inbox</TextLink>
        </nav>
      </header>
      <main>
        <h1>{title}</h1>
        <div className={styles.content}>{children}</div>
      </main>
    </div>
  );
}
