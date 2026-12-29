import { en, type Texts } from "./en.ts";
import { nl } from "./nl.ts";

export type { Texts };

const all: Record<string, Texts> = { en, nl };

/** The languages that have all their texts. Only these can be on the site. */
export const translated = Object.keys(all);

export const textsIn = (language: string): Texts => all[language] ?? en;
