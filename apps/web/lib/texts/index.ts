import { formatsIn } from "../format.ts";
import { en, type Texts } from "./en.ts";

const withFormats = (texts: Texts) => ({
  ...texts,
  ...formatsIn(texts.locale),
});

/** Every word of the screens in one language, with its dates and prices. */
export type Words = ReturnType<typeof withFormats>;

const english = withFormats(en);
const all: Record<string, Words> = { en: english };

export const wordsIn = (language: string): Words => all[language] ?? english;
