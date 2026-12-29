import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { hashOf, newSecret } from "./secrets.ts";
import { session, user } from "./tables.ts";

// By the database's clock (conventions, time).
const inSevenDays = sql`now() + interval '7 days'`;

const isCurrent = (token: string) =>
  and(
    eq(session.tokenHash, hashOf(token)),
    gt(session.expires, sql`now()`),
    isNull(session.dateRevoked),
  );

/**
 * A guest has a session for orders, and a registered user one for the dashboard. Neither can do
 * what the other does (RFC-004).
 */
const isOf = (db: Db, kind: SessionUser["kind"]) =>
  inArray(
    session.userId,
    db.select({ id: user.id }).from(user).where(eq(user.kind, kind)),
  );

/** Continues the guest session of this token for 7 more days, or starts one for a new guest. */
export async function startGuestSession(
  db: Db,
  token: string | undefined,
): Promise<{ token: string; expires: Date }> {
  if (token) {
    const [continued] = await db
      .update(session)
      .set({ expires: inSevenDays })
      .where(and(isCurrent(token), isOf(db, "guest")))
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

/** Starts a session for the dashboard. It is never made longer. */
export async function startUserSession(
  db: Db,
  userId: string,
): Promise<{ token: string; expires: Date }> {
  const token = newSecret();
  const [started] = await db
    .insert(session)
    .values({
      userId,
      tokenHash: hashOf(token),
      expires: sql`now() + interval '12 hours'`,
    })
    .returning({ expires: session.expires });
  return { token, expires: started!.expires };
}

/** Ends this session for the dashboard. A guest session goes on: their orders depend on it. */
export async function endUserSession(db: Db, token: string): Promise<void> {
  await db
    .update(session)
    .set({ dateRevoked: sql`now()` })
    .where(and(isCurrent(token), isOf(db, "registered")));
}

interface SessionUser {
  id: string;
  kind: "guest" | "registered";
}

/** The user of a session that hasn't ended, or null. */
export async function findSessionUser(
  db: Db,
  token: string,
): Promise<SessionUser | null> {
  const [found] = await db
    .select({ id: user.id, kind: user.kind })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .where(isCurrent(token));
  return found ?? null;
}

const noSession = () => refusal("unauthenticated", "There is no session");

/** The guest who is calling. Whatever belongs to one guest starts here. */
export async function currentGuest(db: Db, caller: Caller): Promise<string> {
  const found =
    caller.sessionToken && (await findSessionUser(db, caller.sessionToken));
  if (!found) throw noSession();
  if (found.kind !== "guest")
    throw refusal("forbidden", "A dashboard session has no orders");
  return found.id;
}

/** The registered user who is calling, or null. A guest session counts as none. */
export async function findDashboardUser(
  db: Db,
  caller: Caller,
): Promise<string | null> {
  const found =
    caller.sessionToken && (await findSessionUser(db, caller.sessionToken));
  return found && found.kind === "registered" ? found.id : null;
}

/** The registered user who is calling. Everything in the dashboard starts here. */
export async function currentDashboardUser(
  db: Db,
  caller: Caller,
): Promise<string> {
  const userId = await findDashboardUser(db, caller);
  if (!userId) throw noSession();
  return userId;
}
