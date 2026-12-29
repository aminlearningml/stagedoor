"use client";
import {
  FieldError,
  Group,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
} from "react-aria-components";
import styles from "./text-field.module.css";

/** One line of text, with its label above it. */
export function TextField({
  label,
  value,
  onChange,
  ending,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** A fixed part behind what someone types, such as "@example.com". */
  ending?: string;
  /** What is wrong with the value, and what to do about it. */
  error?: string | undefined;
}) {
  return (
    <AriaTextField
      value={value}
      onChange={onChange}
      isInvalid={Boolean(error)}
      // The page decides when it is right again. Otherwise the browser blocks the form.
      validationBehavior="aria"
      // Browsers would fill in or correct what must be typed exactly.
      autoComplete="off"
      autoCorrect="off"
      spellCheck="false"
      className={styles.field}
    >
      <Label className={styles.label}>{label}</Label>
      <Group className={styles.group}>
        <Input className={styles.input} autoCapitalize="none" />
        {ending && <Text slot="description">{ending}</Text>}
      </Group>
      <FieldError className={styles.error}>{error}</FieldError>
    </AriaTextField>
  );
}
