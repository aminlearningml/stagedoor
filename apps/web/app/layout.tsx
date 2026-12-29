// The tokens first, so that the style of a component can change what they set.
import "../styles/tokens.css";
import "../styles/base.css";
import { GeistSans } from "geist/font/sans";
import type { ReactNode } from "react";
import { DemoBand } from "../components/demo-band.tsx";
import { Visitor } from "../components/visitor.tsx";
import { findSiteLanguages } from "../lib/language.ts";
import { productName } from "../lib/product.ts";
import { findAccount } from "../lib/session.ts";
import { visitorLanguage, words } from "../lib/words.ts";

// Every title says "demo", and search engines are asked not to list any page (RFC-001).
export const metadata = {
  title: {
    default: `${productName} demo`,
    template: `%s · ${productName} demo`,
  },
  robots: { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const language = await visitorLanguage();
  const { aboutSite } = await words();
  return (
    <html lang={language} className={GeistSans.variable}>
      <body>
        <Visitor
          facts={{
            language,
            isSignedIn: await isSignedIn(),
            languages: await offered(),
          }}
        >
          {/* A landmark, so that a screen reader can find it. */}
          <aside aria-label={aboutSite}>
            <DemoBand />
          </aside>
          {children}
        </Visitor>
      </body>
    </html>
  );
}

/** Without them, there is nothing to choose, and the page still works. */
async function offered(): Promise<string[]> {
  try {
    return await findSiteLanguages();
  } catch {
    return [];
  }
}

/** A page about concerts must not fail because we can't tell who is looking. */
async function isSignedIn(): Promise<boolean> {
  try {
    return (await findAccount()) !== null;
  } catch {
    return false;
  }
}
