"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

const often = 20_000;

/** Asks for the page again now and then, so that it shows when the time is up. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, often);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
