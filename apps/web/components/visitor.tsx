"use client";
import { createContext, useContext, type ReactNode } from "react";
import { I18nProvider } from "react-aria-components";
import { wordsIn, type Words } from "../lib/texts/index.ts";

export interface VisitorFacts {
  language: string;
  /** Someone is signed in, also with a shared demo account. */
  isSignedIn: boolean;
  /** The languages that the website offers. */
  languages?: string[];
}

const VisitorContext = createContext<VisitorFacts>({
  language: "en",
  isSignedIn: false,
});

/** Tells every component on the page in which language to speak, and whether someone is signed in. */
export function Visitor({
  facts,
  children,
}: {
  facts: VisitorFacts;
  children: ReactNode;
}) {
  return (
    <VisitorContext value={facts}>
      {/* The names that React Aria gives to buttons follow the language too. */}
      <I18nProvider locale={wordsIn(facts.language).locale}>
        {children}
      </I18nProvider>
    </VisitorContext>
  );
}

export const useVisitor = (): VisitorFacts => useContext(VisitorContext);

/** The words for a component in the browser. A page gets them from lib/words.ts. */
export const useWords = (): Words => wordsIn(useVisitor().language);
