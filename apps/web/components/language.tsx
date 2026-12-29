"use client";
import type { ReactNode } from "react";
import { I18nProvider } from "react-aria-components";

/** Our pages are in English, so the names that React Aria gives to buttons are too. */
export function Language({ children }: { children: ReactNode }) {
  return <I18nProvider locale="en-GB">{children}</I18nProvider>;
}
