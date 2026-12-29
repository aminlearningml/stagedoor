"use client";
import { Button as AriaButton } from "react-aria-components";
import type { ReactNode } from "react";
import styles from "./button.module.css";

/** One main button per screen, the others secondary (design guide, section 4). */
export function Button({
  type = "button",
  variant = "primary",
  onPress,
  isPending = false,
  isDisabled = false,
  children,
}: {
  type?: "button" | "submit";
  variant?: "primary" | "secondary";
  onPress?: () => void;
  /** It is busy with the last press, and ignores another one. */
  isPending?: boolean;
  isDisabled?: boolean;
  children: ReactNode;
}) {
  return (
    <AriaButton
      type={type}
      // Not React Aria's isPending: when the next page opens, it leaves an empty label behind.
      aria-disabled={isPending}
      data-busy={isPending || undefined}
      isDisabled={isDisabled}
      {...(onPress && !isPending && { onPress })}
      className={`${styles.button} ${styles[variant]}`}
    >
      {children}
    </AriaButton>
  );
}
