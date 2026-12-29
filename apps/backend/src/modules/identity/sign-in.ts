import { and, eq } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type { SignInInput, UserSession } from "../../generated/graphql.ts";
import {
  countAttempt,
  findPassword,
  forgetAttempts,
  signInFailed,
  type InTurn,
} from "./passphrase-checks.ts";
import { hashOfNobody, isPassword } from "./passwords.ts";
import { longestPassword } from "./rules.ts";
import { findSessionUser, startUserSession } from "./sessions.ts";
import { user } from "./tables.ts";

export function signIn(
  db: Db,
  inTurn: InTurn,
): (input: SignInInput, caller: Caller) => Promise<UserSession> {
  return async ({ email, passphrase }, caller) => {
    const length = Array.from(passphrase).length;
    if (length < 1 || length > longestPassword) throw signInFailed();
    const account = await inTurn(async () => {
      const found = await findPassword(db, { email });
      // The shared demo accounts never wait: anybody could block them for everybody.
      if (found && !found.isShared) await countAttempt(db, found.credentialId);
      // Also for an unknown address: a faster answer would tell which ones exist.
      const isRight = await isPassword(
        passphrase,
        found?.secretHash ?? hashOfNobody,
      );
      return isRight ? found : undefined;
    });
    if (!account) throw signInFailed();

    return db.transaction(async (transaction) => {
      // The user before the password, as a reset does, so the two can't wait for each other.
      // A new password or a block that happens right now ends this session too.
      const [current] = await transaction
        .select({ userStatus: user.userStatus })
        .from(user)
        .where(eq(user.id, account.userId))
        .for("share");
      if (
        !account.isShared &&
        !(await forgetAttempts(transaction, account.credentialId))
      )
        throw signInFailed();
      if (current?.userStatus !== "active")
        throw refusal("accountBlocked", "This account is blocked");
      if (!account.isShared)
        await rememberAccount(transaction, caller, account.userId);
      return startUserSession(transaction, account.userId);
    });
  };
}

/** The browser knows one account: the last one that signed up or signed in as this guest. */
export async function rememberAccount(
  db: Db,
  caller: Caller,
  accountId: string,
): Promise<void> {
  const guest =
    caller.sessionToken && (await findSessionUser(db, caller.sessionToken));
  if (!guest || guest.kind !== "guest") return;
  await db
    .update(user)
    .set({ accountUserId: accountId })
    .where(and(eq(user.id, guest.id), eq(user.kind, "guest")));
}
