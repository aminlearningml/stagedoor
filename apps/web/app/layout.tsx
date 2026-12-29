// The tokens first, so that the style of a component can change what they set.
import "../styles/tokens.css";
import "../styles/base.css";
import { GeistSans } from "geist/font/sans";
import type { ReactNode } from "react";
import { DemoBand } from "../components/demo-band.tsx";
import { Language } from "../components/language.tsx";
import { productName } from "../lib/product.ts";

// Every title says "demo", and search engines are asked not to list any page (RFC-001).
export const metadata = {
  title: {
    default: `${productName} demo`,
    template: `%s · ${productName} demo`,
  },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>
        {/* A landmark, so that a screen reader can find it. */}
        <aside aria-label="About this website">
          <DemoBand />
        </aside>
        <Language>{children}</Language>
      </body>
    </html>
  );
}
