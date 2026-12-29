// Signing up, and a password that is changed or forgotten (RFC-005, section 6).
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  ChangePasswordInput,
  ResetPasswordInput,
  SignUpInput,
  UserSession,
} from "../../generated/graphql.ts";
import { textsIn } from "../../texts/index.ts";
import { saveAuditEntry } from "./audit.ts";
import { findLanguage } from "./language.ts";
import {
  countAttempt,
  findPassword,
  forgetAttempts,
  signInFailed,
  type InTurn,
} from "./passphrase-checks.ts";
import { hashPassword, isPassword } from "./passwords.ts";
import { isRegistered } from "./roles.ts";
import {
  checkEmail,
  checkPassword,
  checkText,
  isMadeUpEmail,
  longestPassword,
} from "./rules.ts";
import { hashOf, newSecret } from "./secrets.ts";
import {
  currentDashboardUser,
  currentGuest,
  lengthenGuestSession,
  revokeSessions,
  startUserSession,
} from "./sessions.ts";
import { rememberAccount } from "./sign-in.ts";
import { credential, isRegisteredEmail, oneTimeToken, user } from "./tables.ts";

const emailsPerHour = 3;
const linkWorksFor = sql`now() + interval '30 minutes'`;

/** Orders calls Identity, so Identity gets this function of Orders from the server. */
export type AddGuestOrders = (
  transaction: Db,
  guestId: string,
  accountId: string,
) => Promise<void>;

/** Saves the email for a new password, in the transaction of its request. */
export type SaveResetEmail = (
  transaction: Db,
  request: { recipientUserId: string; requestId: string; email: string },
) => Promise<void>;

const emailTaken = () =>
  refusal("emailTaken", "Another account has this email address");
const linkExpired = () =>
  refusal("linkExpired", "This link doesn't work any more");

export function signUp(
  db: Db,
  inTurn: InTurn,
  addGuestOrders: AddGuestOrders,
  demoPasswords: readonly string[],
) {
  return async (input: SignUpInput, caller: Caller): Promise<UserSession> => {
    const guestId = await currentGuest(db, caller);
    const name = checkText("name", input.name, { min: 1, max: 60 });
    const { email, passphrase } = input;
    checkEmail(email);
    checkPassword("passphrase", passphrase, [name, email, ...demoPasswords]);
    if (await isRegistered(db, email)) throw emailTaken();
    // Before the transaction, so that no connection waits for the hash.
    const secretHash = await inTurn(() => hashPassword(passphrase));

    return db.transaction(async (transaction) => {
      // A new account, never the guest itself: the guest's token would open it without a password.
      const [added] = await transaction
        .insert(user)
        .values({
          kind: "registered",
          name,
          email,
          inboxUserId: guestId,
          language: await findLanguage(transaction, guestId),
        })
        // Someone else took the address just now.
        .onConflictDoNothing()
        .returning({ id: user.id });
      if (!added) throw emailTaken();
      const accountId = added.id;
      await transaction
        .insert(credential)
        .values({ userId: accountId, kind: "password", secretHash });
      await rememberAccount(transaction, caller, accountId);
      await lengthenGuestSession(transaction, caller.sessionToken!);
      if (input.addsGuestOrders)
        await addGuestOrders(transaction, guestId, accountId);
      await saveAuditEntry(transaction, {
        userId: accountId,
        action: "User.signedUp",
        subjectId: accountId,
      });
      return startUserSession(transaction, accountId);
    });
  };
}

export function changePassword(
  db: Db,
  inTurn: InTurn,
  demoPasswords: readonly string[],
) {
  return async (
    { currentPassphrase, newPassphrase }: ChangePasswordInput,
    caller: Caller,
  ): Promise<boolean> => {
    const userId = await currentDashboardUser(db, caller);
    const found = await findPassword(db, { userId });
    if (!found) throw signInFailed();
    if (found.isShared)
      throw refusal(
        "sharedAccount",
        "A demo account can't change its password",
      );
    checkPassword("newPassphrase", newPassphrase, [
      found.name!,
      found.email!,
      ...demoPasswords,
    ]);
    if (Array.from(currentPassphrase).length > longestPassword)
      throw signInFailed();
    const secretHash = await inTurn(async () => {
      await countAttempt(db, found.credentialId);
      return (await isPassword(currentPassphrase, found.secretHash))
        ? hashPassword(newPassphrase)
        : undefined;
    });
    if (!secretHash) throw signInFailed();

    await db.transaction(async (transaction) => {
      // The user before the password, in every step: two can't wait for each other.
      await transaction
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, userId))
        .for("update");
      if (!(await forgetAttempts(transaction, found.credentialId)))
        throw signInFailed();
      await replacePassword(transaction, userId, secretHash);
      await revokeSessions(transaction, userId, caller.sessionToken);
      await saveAuditEntry(transaction, {
        userId,
        action: "User.passwordChanged",
        subjectId: userId,
      });
    });
    return true;
  };
}

/** Also ends every code for a new password that still waits. */
async function replacePassword(
  db: Db,
  userId: string,
  secretHash: string,
): Promise<void> {
  await db
    .update(credential)
    .set({ dateEnded: sql`now()` })
    .where(and(eq(credential.userId, userId), isNull(credential.dateEnded)));
  await db.insert(credential).values({ userId, kind: "password", secretHash });
  await endCodes(db, userId);
}

const endCodes = (db: Db, userId: string) =>
  db
    .update(oneTimeToken)
    .set({ dateUsed: sql`now()` })
    .where(and(eq(oneTimeToken.userId, userId), isNull(oneTimeToken.dateUsed)));

/** Always true: the answer must not tell whether the account exists. */
export function requestPasswordReset(db: Db, saveResetEmail: SaveResetEmail) {
  return async (email: string): Promise<boolean> => {
    if (!isMadeUpEmail(email)) return true;
    await db.transaction(async (transaction) => {
      // Locked, so that requests at the same moment are counted one after the other.
      const [account] = await transaction
        .select()
        .from(user)
        .where(isRegisteredEmail(sql`${email}`))
        .for("update");
      if (
        !account?.inboxUserId ||
        account.isShared ||
        account.userStatus !== "active"
      )
        return;
      const recent = await transaction
        // Requests, not attempts to send: those of one request share its moment.
        .select({ dateCreated: oneTimeToken.dateCreated })
        .from(oneTimeToken)
        .where(
          and(
            eq(oneTimeToken.userId, account.id),
            gt(oneTimeToken.dateCreated, sql`now() - interval '1 hour'`),
          ),
        );
      const requests = new Set(recent.map((row) => row.dateCreated.getTime()));
      if (requests.size >= emailsPerHour) return;
      await endCodes(transaction, account.id);
      const [added] = await transaction
        .insert(oneTimeToken)
        .values({ userId: account.id, purpose: "resetPassword" })
        .returning({ id: oneTimeToken.id });
      await saveResetEmail(transaction, {
        recipientUserId: account.inboxUserId,
        requestId: added!.id,
        email: account.email!,
      });
    });
    return true;
  };
}

/** A code that can still be used, of an account that may use it. */
const isUsable = (code: string) =>
  and(
    eq(oneTimeToken.tokenHash, hashOf(code)),
    isNull(oneTimeToken.dateUsed),
    gt(oneTimeToken.expires, sql`now()`),
  );

export function resetPassword(
  db: Db,
  inTurn: InTurn,
  demoPasswords: readonly string[],
) {
  return async ({
    code,
    newPassphrase,
  }: ResetPasswordInput): Promise<boolean> => {
    const [found] = await db
      .select({ userId: user.id, name: user.name, email: user.email })
      .from(oneTimeToken)
      .innerJoin(user, eq(user.id, oneTimeToken.userId))
      .where(and(isUsable(code), eq(user.userStatus, "active")));
    if (!found) throw linkExpired();
    checkPassword("newPassphrase", newPassphrase, [
      found.name!,
      found.email!,
      ...demoPasswords,
    ]);
    const secretHash = await inTurn(() => hashPassword(newPassphrase));

    const { userId } = found;
    await db.transaction(async (transaction) => {
      const [account] = await transaction
        .select({ userStatus: user.userStatus })
        .from(user)
        .where(eq(user.id, userId))
        .for("update");
      // Only once, also when two send it at the same moment.
      const used = await transaction
        .update(oneTimeToken)
        .set({ dateUsed: sql`now()` })
        .where(isUsable(code))
        .returning({ id: oneTimeToken.id });
      if (account?.userStatus !== "active" || used.length === 0)
        throw linkExpired();
      await replacePassword(transaction, userId, secretHash);
      await revokeSessions(transaction, userId);
      await saveAuditEntry(transaction, {
        userId,
        action: "User.passwordReset",
        subjectId: userId,
      });
    });
    return true;
  };
}

/**
 * A later attempt to send gets a row of its own, so the code of an earlier one keeps working:
 * the provider may have accepted that email, and kept it, while we never heard so. The rows of
 * one request share its moment, and end together.
 */
async function saveCode(
  db: Db,
  requestId: string,
  code: string,
): Promise<string> {
  const fields = { tokenHash: hashOf(code), expires: linkWorksFor };
  const first = await db
    .update(oneTimeToken)
    .set(fields)
    .where(and(eq(oneTimeToken.id, requestId), isNull(oneTimeToken.tokenHash)))
    .returning({ userId: oneTimeToken.userId });
  if (first[0]) return first[0].userId;
  const [request] = await db
    .select()
    .from(oneTimeToken)
    .where(eq(oneTimeToken.id, requestId));
  if (!request) throw new Error("The request for a new password is missing");
  const { userId, purpose, dateCreated, dateUsed } = request;
  await db
    .insert(oneTimeToken)
    .values({ ...fields, userId, purpose, dateCreated, dateUsed });
  return userId;
}

/**
 * Writes the email for a new password. The code is made only now, and we keep its hash, so
 * nobody can read it back.
 */
export const writePasswordReset =
  (webUrl: string) => async (transaction: Db, requestId: string) => {
    const code = newSecret();
    const userId = await saveCode(transaction, requestId, code);
    const link = new URL(`/reset-password?code=${code}`, webUrl).href;
    return async (db: Db) => {
      const words = textsIn(await findLanguage(db, userId));
      return {
        subject: words.passwordSubject,
        text: `${words.setPassword(link)}\n\n${words.passwordNote}`,
        // Nothing that a visitor typed is in here.
        html: `<!doctype html>
<html lang="${words.language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${words.passwordSubject}</title></head>
<body style="margin:0 auto;padding:24px;max-width:560px;font:16px/1.5 system-ui,sans-serif;color:#1a1a1a;background:#ffffff;overflow-wrap:anywhere">
<p><a href="${link}" target="_blank" rel="noopener noreferrer" style="color:#1a1a1a;font-weight:bold">${words.passwordSubject}</a></p>
<p>${words.passwordNote}</p>
</body>
</html>
`,
      };
    };
  };
