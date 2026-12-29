import type { Db } from "../../database.ts";
import { auditEntry } from "./tables.ts";

type Action =
  | `MusicEvent.${"created" | "updated" | "published" | "deleted"}`
  | `MusicEvent.${"cancelled" | "postponed" | "moved"}`
  | `RefundRequest.${"accepted" | "approved" | "declined"}`
  | `Offer.${"paused" | "resumed"}`
  | "PlatformSettings.changed"
  | `FeePromotion.${"started" | "ended"}`
  | "PayoutAccount.changed"
  | `DiscountCode.${"created" | "paused" | "resumed"}`
  | `TicketInvitation.${"created" | "withdrawn"}`
  | `OrganizationRole.${"invited" | "joined" | "removed" | "left"}`
  | `Organization.${"created" | "blocked" | "unblocked"}`
  | `User.${"signedUp" | "passwordChanged" | "passwordReset" | "blocked" | "unblocked"}`;

/** Call it in the transaction of the change itself, so neither exists without the other. */
export async function saveAuditEntry(
  db: Db,
  entry: {
    userId: string;
    /** None for what happens to an account. */
    organizerId?: string;
    /** Never an address or a password. */
    reason?: string;
    action: Action;
    subjectId: string;
  },
): Promise<void> {
  await db.insert(auditEntry).values({
    actorKind: "user",
    actorUserId: entry.userId,
    organizationId: entry.organizerId ?? null,
    reason: entry.reason ?? null,
    action: entry.action,
    subjectKind: entry.action.split(
      ".",
    )[0] as (typeof auditEntry.$inferInsert)["subjectKind"],
    subjectId: entry.subjectId,
  });
}
