import Link from "next/link";
import styles from "./tabs.module.css";

/** Pages that belong together, with the one that is open. */
export function Tabs({
  label,
  current,
  tabs,
}: {
  label: string;
  /** The address of the tab that is open. */
  current: string;
  tabs: { href: string; name: string }[];
}) {
  return (
    <nav aria-label={label} className={styles.tabs}>
      {tabs.map(({ href, name }) => (
        <Link
          key={href}
          href={href}
          className={styles.tab}
          {...(href === current && { "aria-current": "page" as const })}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
