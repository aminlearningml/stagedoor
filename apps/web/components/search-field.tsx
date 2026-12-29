"use client";
import {
  Input,
  Label,
  SearchField as AriaSearchField,
} from "react-aria-components";
import { Button } from "./button.tsx";
import styles from "./search-field.module.css";

/**
 * One box and its button. It is a plain form: the search becomes part of the address, so it
 * can be shared, the Back button works, and it works before any script has loaded.
 */
export function SearchField({
  action,
  name,
  label,
  value = "",
  submit,
  maxLength,
}: {
  action: string;
  name: string;
  label: string;
  value?: string;
  submit: string;
  maxLength?: number;
}) {
  return (
    <search>
      <form action={action} method="get" className={styles.form}>
        {/* A new value, such as after Back, starts the field anew. */}
        <AriaSearchField
          key={value}
          name={name}
          defaultValue={value}
          maxLength={maxLength}
          className={styles.field}
        >
          <Label className={styles.label}>{label}</Label>
          <Input className={styles.input} />
        </AriaSearchField>
        <Button type="submit">{submit}</Button>
      </form>
    </search>
  );
}
