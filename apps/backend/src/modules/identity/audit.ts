import type { Db } from "../../database.ts";
import { auditEntry } from "./tables.ts";

type Action =
  | `MusicEvent.${"created" | "updated" | "published" | "deleted"}`
  | `Offer.${"paused" | "resumed"}`;

/** Call it in the transaction of the change itself, so neither exists without the other. */
export async function saveAuditEntry(
  db: Db,
  entry: {
    userId: string;
    organizerId: string;
    action: Action;
    subjectId: string;
  },
): Promise<void> {
  await db.insert(auditEntry).values({
    actorKind: "user",
    actorUserId: entry.userId,
    organizationId: entry.organizerId,
    action: entry.action,
    subjectKind: entry.action.startsWith("Offer.") ? "Offer" : "MusicEvent",
    subjectId: entry.subjectId,
  });
}
