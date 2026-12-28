import { GeistSans } from "geist/font/sans";
import type { ReactNode } from "react";
import { productName } from "../lib/product.ts";
import "../styles/tokens.css";
import "../styles/base.css";

export const metadata = { title: productName };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>{children}</body>
    </html>
  );
}
