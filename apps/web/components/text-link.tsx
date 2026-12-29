import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./text-link.module.css";

/** A link on its own line, large enough to press. */
export function TextLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={styles.link}>
      {children}
    </Link>
  );
}
