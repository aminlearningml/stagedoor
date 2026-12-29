// Which concerts an organiser can be paid for (RFC-007, section 10). Billing calls only
// Identity, so this asks Catalog and Orders for it.
import type { FindReady } from "./modules/billing/index.ts";
import { findSettledConcerts } from "./modules/catalog/index.ts";
import { findConcertsWithOpenRequests } from "./modules/orders/index.ts";

const daysAfterConcert = 7;

export const findReady: FindReady = async (db, musicEventIds) => {
  const settled = await findSettledConcerts(
    db,
    musicEventIds,
    daysAfterConcert,
  );
  const waiting = new Set(await findConcertsWithOpenRequests(db, settled));
  return new Set(settled.filter((id) => !waiting.has(id)));
};
