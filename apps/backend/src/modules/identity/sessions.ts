import { and, eq, gt, sql } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { hashOf, newSecret } from "./secrets.ts";
import { session, user } from "./tables.ts";

// By the database's clock (conventions, time).
const inSevenDays = sql`now() + interval '7 days'`;

const isCurrent = (token: string) =>
  and(eq(session.tokenHash, hashOf(token)), gt(session.expires, sql`now()`));

/** Continues the session of this token for 7 more days, or starts one for a new guest. */
export async function startGuestSession(
  db: Db,
  token: string | undefined,
): Promise<{ token: string; expires: Date }> {
  if (token) {
    const [continued] = await db
      .update(session)
      .set({ expires: inSevenDays })
      .where(isCurrent(token))
      .returning({ expires: session.expires });
    if (continued) return { token, expires: continued.expires };
  }
  const newToken = newSecret();
  const expires = await db.transaction(async (transaction) => {
    const [guest] = await transaction
      .insert(user)
      .values({ kind: "guest" })
      .returning({ id: user.id });
    const [started] = await transaction
      .insert(session)
      .values({
        userId: guest!.id,
        tokenHash: hashOf(newToken),
        expires: inSevenDays,
      })
      .returning({ expires: session.expires });
    return started!.expires;
  });
  return { token: newToken, expires };
}

/** The user of a session that hasn't ended, or null. */
export async function findSessionUser(
  db: Db,
  token: string,
): Promise<string | null> {
  const [found] = await db
    .select({ userId: session.userId })
    .from(session)
    .where(isCurrent(token));
  return found?.userId ?? null;
}

/** The user who is calling. Whatever belongs to one user starts here. */
export async function currentUser(db: Db, caller: Caller): Promise<string> {
  const userId =
    caller.sessionToken && (await findSessionUser(db, caller.sessionToken));
  if (!userId) throw refusal("unauthenticated", "There is no session");
  return userId;
}
