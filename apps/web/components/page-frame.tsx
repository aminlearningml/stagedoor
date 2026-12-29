"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { LanguageChoice } from "./language-choice.tsx";
import { Logo } from "./logo.tsx";
import { TextLink } from "./text-link.tsx";
import { useVisitor, useWords } from "./visitor.tsx";
import styles from "./page-frame.module.css";

/** What every page for customers has: the logo, the way to your things, and a title. */
export function PageFrame({
  title,
  above,
  banner,
  width = "text",
  children,
}: {
  /** Left out only when the banner has it. */
  title?: ReactNode;
  /** Something small above the title, such as the way back. */
  above?: ReactNode;
  /** As wide as the screen, between the menu and the title. */
  banner?: ReactNode;
  /** "text" is for one column, such as a form. */
  width?: "text" | "wide";
  children: ReactNode;
}) {
  const { nav } = useWords();
  const { isSignedIn } = useVisitor();
  const less = (
    <>
      <TextLink href="/inbox">{nav.inbox}</TextLink>
      <TextLink href="/dashboard">{nav.sell}</TextLink>
    </>
  );
  return (
    <div className={styles.frame}>
      <header className={styles.header}>
        <Link href="/" className={styles.home}>
          <Logo />
        </Link>
        <nav aria-label={nav.label} className={styles.links}>
          <TextLink href="/orders">{nav.myTickets}</TextLink>
          <span className={styles.onWide}>{less}</span>
          {isSignedIn ? (
            <TextLink href="/account">{nav.account}</TextLink>
          ) : (
            <TextLink href="/sign-in">{nav.signIn}</TextLink>
          )}
        </nav>
      </header>
      <main>
        {banner}
        <div className={`${styles.content} ${styles[width]}`}>
          {above}
          {title && <h1>{title}</h1>}
          {children}
        </div>
      </main>
      <footer className={styles.footer}>
        <nav
          aria-label={nav.more}
          className={`${styles.links} ${styles.onNarrow}`}
        >
          {less}
        </nav>
        <LanguageChoice />
      </footer>
    </div>
  );
}
