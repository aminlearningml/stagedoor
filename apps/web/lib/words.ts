import { cache } from "react";
import { cookies } from "next/headers";
import { findSiteLanguages } from "./language.ts";
import { findAccount } from "./session.ts";
import { wordsIn, type Words } from "./texts/index.ts";

export const languageCookie = "language";

/**
 * The language of this visitor: the one they chose in this browser, or else the one of their
 * account. English when the website doesn't offer it (RFC-007, section 12).
 */
export const visitorLanguage = cache(async (): Promise<string> => {
  try {
    const wanted =
      (await cookies()).get(languageCookie)?.value ??
      (await findAccount())?.language;
    if (!wanted || wanted === "en") return "en";
    return (await findSiteLanguages()).includes(wanted) ? wanted : "en";
  } catch {
    // A page must not fail because we can't tell the language.
    return "en";
  }
});

/** The words for a page. A component in the browser gets them from useWords. */
export const words = async (): Promise<Words> =>
  wordsIn(await visitorLanguage());
