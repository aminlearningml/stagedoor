"use client";
import Link from "next/link";
import { Button as AriaButton } from "react-aria-components";
import type { ReactNode } from "react";
import styles from "./button.module.css";

interface Look {
  /** "danger" is for what takes something away. */
  variant?: "primary" | "secondary" | "danger";
  /** As wide as what it is in, such as below a form. */
  isWide?: boolean;
}

const classOf = ({ variant = "primary", isWide = false }: Look) =>
  `${styles.button} ${styles[variant]} ${isWide ? styles.wide : ""}`;

/** One main button per screen, the others secondary (design guide, section 4). */
export function Button({
  type = "button",
  label,
  onPress,
  isPending = false,
  isDisabled = false,
  children,
  ...look
}: Look & {
  type?: "button" | "submit";
  /** For a screen reader, when the words on it say too little by themselves. */
  label?: string;
  onPress?: () => void;
  /** It is busy with the last press, and ignores another one. */
  isPending?: boolean;
  isDisabled?: boolean;
  children: ReactNode;
}) {
  return (
    <AriaButton
      type={type}
      {...(label && { "aria-label": label })}
      // Not React Aria's isPending: when the next page opens, it leaves an empty label behind.
      aria-disabled={isPending}
      data-busy={isPending || undefined}
      isDisabled={isDisabled}
      {...(onPress && !isPending && { onPress })}
      className={classOf(look)}
    >
      {children}
    </AriaButton>
  );
}

/** Looks like a button, and leads to a page. */
export function ButtonLink({
  href,
  children,
  ...look
}: Look & { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={classOf(look)}>
      {children}
    </Link>
  );
}
