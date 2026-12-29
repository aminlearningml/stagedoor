"use client";
import { Button as AriaButton } from "react-aria-components";
import type { ReactNode } from "react";
import styles from "./button.module.css";

/** One main button per screen, the others secondary (design guide, section 4). */
export function Button({
  type = "button",
  variant = "primary",
  children,
}: {
  type?: "button" | "submit";
  variant?: "primary" | "secondary";
  children: ReactNode;
}) {
  return (
    <AriaButton type={type} className={`${styles.button} ${styles[variant]}`}>
      {children}
    </AriaButton>
  );
}
