"use client";
import { useState } from "react";
import { Button } from "./button.tsx";
import { NeedsScript } from "./needs-script.tsx";
import { useWords } from "./visitor.tsx";
import styles from "./email-frame.module.css";

/**
 * Shows an email that we don't trust. Its HTML is in a frame of its own, where no script runs
 * and which can't reach our page (RFC-003, section 5).
 */
export function EmailFrame({
  subject,
  html,
  text,
}: {
  subject: string;
  html: string;
  text: string;
}) {
  const { inbox } = useWords();
  const [isPlain, setIsPlain] = useState(false);
  return (
    <div className={styles.email}>
      {isPlain ? (
        <p className={styles.text}>{text}</p>
      ) : (
        <iframe
          title={subject}
          srcDoc={html}
          // Only this much is allowed: a link opens in a new tab, which is an ordinary one.
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          className={styles.frame}
        />
      )}
      <NeedsScript>
        <Button variant="secondary" onPress={() => setIsPlain(!isPlain)}>
          {isPlain ? inbox.withLayout : inbox.asText}
        </Button>
      </NeedsScript>
    </div>
  );
}
