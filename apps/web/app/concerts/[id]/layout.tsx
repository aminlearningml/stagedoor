import type { ReactNode } from "react";
import { Basket } from "./basket.tsx";

// It stays while someone goes from the concert to the seats and back.
export default function ConcertLayout({ children }: { children: ReactNode }) {
  return <Basket>{children}</Basket>;
}
