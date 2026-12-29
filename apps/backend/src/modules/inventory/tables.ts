import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

/** The places that one or more ticket types draw from, such as 5,000 standing. */
export const stockPool = pgTable(
  "StockPool",
  {
    id: id(),
    musicEventId: uuid("musicEventId").notNull(),
    name: text("name").notNull(),
    capacity: integer("capacity").notNull(),
    available: integer("available").notNull(),
  },
  (table) => [
    index("StockPool_musicEventId").on(table.musicEventId),
    check(
      "StockPool_available",
      sql`${table.available} between 0 and ${table.capacity}`,
    ),
  ],
);

/** The counter of one offer, with its own limit. */
export const stock = pgTable(
  "Stock",
  {
    id: id(),
    offerId: uuid("offerId").notNull().unique("Stock_offerId"),
    musicEventId: uuid("musicEventId").notNull(),
    stockPoolId: uuid("stockPoolId")
      .notNull()
      .references(() => stockPool.id),
    capacity: integer("capacity").notNull(),
    available: integer("available").notNull(),
  },
  (table) => [
    index("Stock_musicEventId").on(table.musicEventId),
    check(
      "Stock_available",
      sql`${table.available} between 0 and ${table.capacity}`,
    ),
  ],
);
