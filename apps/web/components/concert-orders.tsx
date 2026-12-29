import Link from "next/link";
import type { ReactNode } from "react";
import { ConcertDrawing } from "./concert-drawing.tsx";
import styles from "./concert-orders.module.css";

export interface OrderRow {
  href: string;
  tickets: string;
  label: ReactNode;
  price: string;
}

/** One concert, with every order that someone placed for it. Each order is a link. */
export function ConcertOrders({
  seed,
  name,
  lines,
  orders,
}: {
  seed: string;
  name: string;
  lines: string[];
  orders: OrderRow[];
}) {
  return (
    <section className={styles.concert} aria-label={name}>
      <span className={styles.picture}>
        <ConcertDrawing seed={seed} />
      </span>
      <div className={styles.text}>
        <h2 className={styles.name}>{name}</h2>
        {lines.map((line) => (
          <p key={line} className={styles.about}>
            {line}
          </p>
        ))}
        <ul className={styles.orders}>
          {orders.map((order) => (
            <li key={order.href}>
              <Link href={order.href} className={styles.order}>
                <span className={styles.tickets}>{order.tickets}</span>{" "}
                {order.label}{" "}
                <span className={styles.price}>{order.price}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
