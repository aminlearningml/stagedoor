"use client";
import { useId } from "react";
import styles from "./select.module.css";

export interface SelectOption<Value extends string> {
  value: Value;
  label: string;
}

/**
 * Chooses one of many options. It is the browser's own list, which every phone shows in the way
 * its owner knows.
 */
export function Select<Value extends string>({
  label,
  options,
  value,
  onChange,
  error,
}: {
  label: string;
  options: SelectOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  /** What is wrong with the choice, and what to do about it. */
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <select
        id={id}
        className={styles.select}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.currentTarget.value as Value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <span id={`${id}-error`} className={styles.error}>
          {error}
        </span>
      )}
    </div>
  );
}
