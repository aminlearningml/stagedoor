import { wordsIn, type Words } from "./texts/index.ts";

/** The language of this visitor. Only English, until a second file of texts exists. */
export const visitorLanguage = async (): Promise<string> => "en";

/** The words for a page. A component in the browser gets them from useWords. */
export const words = async (): Promise<Words> =>
  wordsIn(await visitorLanguage());
