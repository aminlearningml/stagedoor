"use client";
import { Label, Radio, RadioGroup } from "react-aria-components";
import styles from "./choice.module.css";

export interface ChoiceOption<Value extends string> {
  value: Value;
  label: string;
}

/** Chooses one of a few options. All of them stay in sight. */
export function Choice<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ChoiceOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <RadioGroup
      value={value}
      onChange={(next) => onChange(next as Value)}
      className={styles.group}
    >
      <Label className={styles.label}>{label}</Label>
      {options.map((option) => (
        <Radio
          key={option.value}
          value={option.value}
          className={styles.option}
        >
          <span className={styles.mark} aria-hidden="true" />
          {option.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}
