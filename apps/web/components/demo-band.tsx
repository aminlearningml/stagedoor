"use client";
import { useWords } from "./visitor.tsx";
import styles from "./demo-band.module.css";

/** On top of every page, and it can't be closed (RFC-001). */
export function DemoBand() {
  return <p className={styles.band}>{useWords().demoBand}</p>;
}
