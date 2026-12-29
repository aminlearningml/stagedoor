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
  type = "text",
  inputMode,
  autoComplete = "off",
  ending,
  hint,
  error,
  isReadOnly = false,
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  /** With "password", nobody can read along. */
  type?: "text" | "password" | "date" | "time" | "datetime-local";
  /** Which keys a phone shows. */
  inputMode?: "decimal" | "numeric";
  /** What a browser or a password manager may fill in. "off" is for made-up values. */
  autoComplete?:
    "off" | "name" | "username" | "current-password" | "new-password";
  /** A fixed part behind what someone types, such as "@example.com". */
  ending?: string;
  /** What the value must be, in sight before anything is wrong. */
  hint?: string;
  /** What is wrong with the value, and what to do about it. */
  error?: string | undefined;
  /** Only to look at and to copy. */
  isReadOnly?: boolean;
}) {
  return (
    <AriaTextField
      type={type}
      value={value}
      {...(onChange && { onChange })}
      isReadOnly={isReadOnly}
      isInvalid={Boolean(error)}
      // The page decides when it is right again. Otherwise the browser blocks the form.
      validationBehavior="aria"
      autoComplete={autoComplete}
      // Browsers would correct what must be typed exactly.
      autoCorrect="off"
      spellCheck="false"
      className={styles.field}
    >
      <Label className={styles.label}>{label}</Label>
      <Group className={styles.group}>
        <Input
          className={styles.input}
          {...(inputMode && { inputMode })}
          autoCapitalize={autoComplete === "name" ? "words" : "none"}
        />
        {ending && <span className={styles.ending}>{ending}</span>}
      </Group>
      {hint && !error && (
        <Text slot="description" className={styles.hint}>
          {hint}
        </Text>
      )}
      <FieldError className={styles.error}>{error}</FieldError>
    </AriaTextField>
  );
}
