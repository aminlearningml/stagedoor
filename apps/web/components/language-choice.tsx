"use client";
import { sendChange } from "../lib/send-change.ts";
import { Select } from "./select.tsx";
import { useVisitor, useWords } from "./visitor.tsx";

/** Each language by its own name, so that someone finds theirs. */
const names: Record<string, string> = { en: "English", nl: "Nederlands" };

/** Only when there is something to choose. */
export function LanguageChoice() {
  const { language, languages = [] } = useVisitor();
  const { nav } = useWords();
  if (languages.length < 2) return null;
  return (
    <Select
      label={nav.language}
      value={language}
      options={languages.map((one) => ({
        value: one,
        label: names[one] ?? one,
      }))}
      onChange={async (next) => {
        const { code } = await sendChange("/api/language", { language: next });
        // A whole new page, so that every word changes.
        if (!code) window.location.reload();
      }}
    />
  );
}
