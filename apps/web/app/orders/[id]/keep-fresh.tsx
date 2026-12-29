"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Asks for the page again now and then, so that it shows when something changed. */
export function KeepFresh({ everySeconds = 20 }: { everySeconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everySeconds * 1000);
    return () => clearInterval(timer);
  }, [router, everySeconds]);
  return null;
}
