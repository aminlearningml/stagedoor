import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type { SignInInput, UserSession } from "../../generated/graphql.ts";
import { hashOfNobody, isPassword } from "./passwords.ts";
import { queue } from "./queue.ts";
import { startUserSession } from "./sessions.ts";
import { credential, isRegisteredEmail, user } from "./tables.ts";

const longestPassword = 128;

export function signIn(db: Db): (input: SignInInput) => Promise<UserSession> {
  // Each hash takes 19 MiB, so many at once could use up the memory of a small server.
  const inTurn = queue({ atOnce: 2, waiting: 20 }, () =>
    refusal("tooManyAttempts", "Too many people are signing in right now"),
  );
  return async ({ email, passphrase }) => {
    const length = Array.from(passphrase).length;
    if (length < 1 || length > longestPassword) throw failed();
    const userId = await inTurn(async () => {
      const found = await findPassword(db, email);
      // Also for an unknown address: a faster answer would tell which ones exist.
      const isRight = await isPassword(
        passphrase,
        found?.secretHash ?? hashOfNobody,
      );
      return isRight ? found?.userId : undefined;
    });
    if (!userId) throw failed();
    return startUserSession(db, userId);
  };
}

const failed = () =>
  refusal(
    "signInFailed",
    "This email address and password don't belong together",
  );

async function findPassword(db: Db, email: string) {
  // PostgreSQL can't hold the character 0.
  if (email.includes("\0")) return undefined;
  const [found] = await db
    .select({ userId: user.id, secretHash: credential.secretHash })
    .from(user)
    .innerJoin(
      credential,
      and(
        eq(credential.userId, user.id),
        eq(credential.kind, "password"),
        isNull(credential.dateEnded),
      ),
    )
    .where(isRegisteredEmail(sql`${email}`));
  return found;
}
