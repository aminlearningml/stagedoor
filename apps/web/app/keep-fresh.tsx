"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

const patienceMs = 3 * 60_000;
const slowSeconds = 60;

/**
 * Asks for the page again now and then, so that it shows when something changed. After a few
 * minutes it asks less often, because what we wait for can take hours.
 */
export function KeepFresh({ everySeconds = 20 }: { everySeconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    let timer = setInterval(refresh, everySeconds * 1000);
    const slowDown = setTimeout(() => {
      clearInterval(timer);
      timer = setInterval(refresh, slowSeconds * 1000);
    }, patienceMs);
    return () => {
      clearInterval(timer);
      clearTimeout(slowDown);
    };
  }, [router, everySeconds]);
  return null;
}
