import Image from "next/image";
import { productName } from "../lib/product.ts";
import picture from "./logo.svg";
import styles from "./logo.module.css";

export function Logo() {
  return (
    <span className={styles.logo}>
      {/* The name next to it says what this is, so the picture is silent. */}
      <Image className={styles.picture} src={picture} alt="" />
      {productName}
    </span>
  );
}
