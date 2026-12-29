import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { hashOf, newSecret } from "./secrets.ts";
import { guestAccessToken } from "./tables.ts";

/** A new code to look at one order. We keep only its hash, so nobody can read it back. */
export async function makeLinkCode(
  db: Db,
  link: { userId: string; orderId: string; expires: Date },
): Promise<string> {
  const code = newSecret();
  await db
    .insert(guestAccessToken)
    .values({ ...link, tokenHash: hashOf(code) });
  return code;
}

/** Ends every link to an order. */
export async function revokeLinks(db: Db, orderId: string): Promise<void> {
  await db
    .update(guestAccessToken)
    .set({ dateRevoked: sql`now()` })
    .where(
      and(
        eq(guestAccessToken.orderId, orderId),
        isNull(guestAccessToken.dateRevoked),
      ),
    );
}

/** Whose order this code may show, or null. It changes nothing, however often it is used. */
export async function findLinkUser(
  db: Db,
  orderId: string,
  code: string,
): Promise<string | null> {
  const [found] = await db
    .select({ userId: guestAccessToken.userId })
    .from(guestAccessToken)
    .where(
      and(
        eq(guestAccessToken.tokenHash, hashOf(code)),
        eq(guestAccessToken.orderId, orderId),
        gt(guestAccessToken.expires, sql`now()`),
        isNull(guestAccessToken.dateRevoked),
      ),
    );
  return found?.userId ?? null;
}
