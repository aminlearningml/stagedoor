// How a password is checked, and how many wrong ones an account takes (RFC-005, section 6).
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { queue } from "./queue.ts";
import { credential, isRegisteredEmail, user } from "./tables.ts";

const mostWrong = 10;
const wait = sql`interval '15 minutes'`;

/**
 * Each hash takes 19 MiB, so many at once could use up the memory of a small server. Everything
 * that makes or checks a hash waits here.
 */
export type InTurn = ReturnType<typeof queue>;
export const hashQueue = (): InTurn =>
  queue({ atOnce: 2, waiting: 20 }, () =>
    refusal("tooManyAttempts", "Too many people are signing in right now"),
  );

export const signInFailed = () =>
  refusal(
    "signInFailed",
    "This email address and password don't belong together",
  );

/** The account with this address and its password, if there is one. */
export async function findPassword(
  db: Db,
  whose: { email: string } | { userId: string },
) {
  // PostgreSQL can't hold the character 0.
  if ("email" in whose && whose.email.includes("\0")) return undefined;
  const [found] = await db
    .select({
      userId: user.id,
      isShared: user.isShared,
      name: user.name,
      email: user.email,
      credentialId: credential.id,
      secretHash: credential.secretHash,
    })
    .from(user)
    .innerJoin(
      credential,
      and(
        eq(credential.userId, user.id),
        eq(credential.kind, "password"),
        isNull(credential.dateEnded),
      ),
    )
    .where(
      "email" in whose
        ? isRegisteredEmail(sql`${whose.email}`)
        : eq(user.id, whose.userId),
    );
  return found;
}

/**
 * Counts the attempt as wrong before the hash is checked, so that 100 at the same moment count
 * as 100. The right password sets the count back with forgetAttempts.
 */
export async function countAttempt(
  db: Db,
  credentialId: string,
): Promise<void> {
  // A quiet period starts the count again.
  const count = sql`case when ${credential.dateLastFailed} > now() - ${wait} then ${credential.failedAttempts} + 1 else 1 end`;
  const counted = await db
    .update(credential)
    .set({
      failedAttempts: count,
      dateLastFailed: sql`now()`,
      blockedUntil: sql`case when ${count} >= ${mostWrong} then now() + ${wait} end`,
    })
    .where(
      and(
        eq(credential.id, credentialId),
        or(
          isNull(credential.blockedUntil),
          lte(credential.blockedUntil, sql`now()`),
        ),
      ),
    )
    .returning({ id: credential.id });
  if (counted.length === 0)
    throw refusal(
      "signInBlocked",
      "Too many wrong passwords. Wait 15 minutes and try again",
    );
}

/** After the right password. False when the password was replaced meanwhile. */
export async function forgetAttempts(
  db: Db,
  credentialId: string,
): Promise<boolean> {
  const rows = await db
    .update(credential)
    .set({ failedAttempts: 0, dateLastFailed: null, blockedUntil: null })
    .where(and(eq(credential.id, credentialId), isNull(credential.dateEnded)))
    .returning({ id: credential.id });
  return rows.length > 0;
}
