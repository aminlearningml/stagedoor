"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo.tsx";
import { useWords } from "./visitor.tsx";
import styles from "./dashboard-frame.module.css";

/** What every page for organisers has: a dark menu at the side, and a title. */
export function DashboardFrame({
  organizerName,
  who,
  current,
  links,
  signOut,
  title,
  aside,
  children,
}: {
  organizerName: string;
  /** Such as "Olga Smit, owner". */
  who: string;
  /** The address of the menu item of this page. */
  current: string;
  links: { href: string; name: string }[];
  /** The button to sign out. */
  signOut: ReactNode;
  title: ReactNode;
  /** Next to the title, such as the main button. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { organizer } = useWords();
  return (
    <div className={styles.frame}>
      <div className={styles.side}>
        <Link href="/" className={styles.home}>
          <Logo />
        </Link>
        <p className={styles.who}>
          <strong>{organizerName}</strong>
          <br />
          {who}
        </p>
        <nav aria-label={organizer.menu} className={styles.menu}>
          {links.map(({ href, name }) => (
            <Link
              key={name}
              href={href}
              className={styles.link}
              {...(href === current && { "aria-current": "page" as const })}
            >
              {name}
            </Link>
          ))}
        </nav>
        {signOut}
      </div>
      <main className={styles.main}>
        <div className={styles.heading}>
          <h1>{title}</h1>
          {aside}
        </div>
        {children}
      </main>
    </div>
  );
}
