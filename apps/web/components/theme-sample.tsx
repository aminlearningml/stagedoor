import type { ReactNode } from "react";
import styles from "./theme-sample.module.css";

/** Shows what is inside in one of the two looks, whatever the device asks for. */
export function ThemeSample({
  theme,
  children,
}: {
  theme: "light" | "dark";
  children: ReactNode;
}) {
  return (
    <section data-theme={theme} className={`${styles.sample} ${styles[theme]}`}>
      <h2>{theme === "light" ? "Light" : "Dark"}</h2>
      {children}
    </section>
  );
}
