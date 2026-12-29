import { and, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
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
 * A guest has a session, and so has a registered user. The session of a shared demo account is
 * only for the dashboard (RFC-004), that of an own account also for orders (RFC-005).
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
      // Never shorter: signing up made it last 90 days (RFC-005).
      .set({ expires: sql`greatest(${session.expires}, ${inSevenDays})` })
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

/** The guest keeps the emails for a new password, so the session must last (RFC-005). */
export async function lengthenGuestSession(
  db: Db,
  token: string,
): Promise<void> {
  await db
    .update(session)
    .set({
      expires: sql`greatest(${session.expires}, now() + interval '90 days')`,
    })
    .where(isCurrent(token));
}

/** Ends every session of this user, except that of the given token. */
export async function revokeSessions(
  db: Db,
  userId: string,
  exceptToken?: string,
): Promise<void> {
  await db
    .update(session)
    .set({ dateRevoked: sql`now()` })
    .where(
      and(
        eq(session.userId, userId),
        isNull(session.dateRevoked),
        exceptToken ? ne(session.tokenHash, hashOf(exceptToken)) : undefined,
      ),
    );
}

interface SessionUser {
  id: string;
  kind: "guest" | "registered";
  email: string | null;
  isShared: boolean;
}

/** The user of a session that hasn't ended, or null. A blocked account has none. */
export async function findSessionUser(
  db: Db,
  token: string,
): Promise<SessionUser | null> {
  const [found] = await db
    .select({
      id: user.id,
      kind: user.kind,
      email: user.email,
      isShared: user.isShared,
    })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .where(and(isCurrent(token), eq(user.userStatus, "active")));
  return found ?? null;
}

const noSession = () => refusal("unauthenticated", "There is no session");

const findCaller = async (db: Db, caller: Caller) =>
  caller.sessionToken ? findSessionUser(db, caller.sessionToken) : null;

/** The guest who is calling. */
export async function currentGuest(db: Db, caller: Caller): Promise<string> {
  const found = await findCaller(db, caller);
  if (!found) throw noSession();
  if (found.kind !== "guest")
    throw refusal("forbidden", "This needs the session of a visitor");
  return found.id;
}

/** Who is calling about orders: a guest, or an own account. Whatever belongs to one starts here. */
export async function currentCustomer(
  db: Db,
  caller: Caller,
): Promise<{ id: string; accountEmail: string | null }> {
  const found = await findCaller(db, caller);
  if (!found) throw noSession();
  if (found.isShared)
    throw refusal("forbidden", "A demo account has no orders");
  return {
    id: found.id,
    accountEmail: found.kind === "registered" ? found.email : null,
  };
}

/** Who is calling as a customer, or null. */
export async function findCustomer(
  db: Db,
  caller: Caller,
): Promise<string | null> {
  const found = await findCaller(db, caller);
  return found && !found.isShared ? found.id : null;
}

/** The registered user who is calling, or null. A guest session counts as none. */
export async function findDashboardUser(
  db: Db,
  caller: Caller,
): Promise<string | null> {
  const found = await findCaller(db, caller);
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
