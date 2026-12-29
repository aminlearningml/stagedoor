"use client";
import { useState } from "react";
import { Button } from "../components/button.tsx";
import { useWords } from "../components/visitor.tsx";

/** Copies the whole address of a page of ours. */
export function CopyLink({
  path,
  variant = "secondary",
}: {
  path: string;
  variant?: "primary" | "secondary";
}) {
  const { organizer } = useWords();
  const [isCopied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(`${window.location.origin}${path}`);
    setCopied(Boolean(navigator.clipboard));
  };
  return (
    <Button variant={variant} onPress={copy}>
      {isCopied ? organizer.copied : organizer.copyLink}
    </Button>
  );
}
