"use client";
import type { ReactNode } from "react";
import styles from "./form.module.css";

/** Fields below each other, with their button. Pressing Enter sends it too. */
export function Form({
  label,
  onSubmit,
  children,
}: {
  label: string;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <form
      aria-label={label}
      // Never "get": before the scripts have loaded, a password could end up in the address.
      method="post"
      noValidate
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}
