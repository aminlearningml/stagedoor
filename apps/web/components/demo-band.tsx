import styles from "./demo-band.module.css";

/** On top of every page, and it can't be closed (RFC-001). */
export function DemoBand() {
  return (
    <p className={styles.band}>
      This is a demo website for learning. The concerts are made up, and no
      tickets are really sold.
    </p>
  );
}
