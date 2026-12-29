import { cache } from "react";
import { cookies } from "next/headers";
import { graphql } from "../generated/index.ts";
import type { CurrentUserQuery } from "../generated/graphql.ts";
import { askBackend, BackendRefused } from "./backend.ts";
import { saveLanguage } from "./language.ts";

// Two sessions that never mix (RFC-004, section 6, and RFC-005, section 11). The guest of this
// browser stays when someone signs in, because their orders and emails depend on it.
// Never pass a token to the browser's code.
const guestCookie = "session";
const accountCookie = "dashboardSession";

const start = graphql(`
  mutation StartGuestSession {
    startGuestSession {
      token
      expires
    }
  }
`);

const who = graphql(`
  query CurrentUser {
    currentUser {
      id
      name
      email
      language
      isShared
      organizationRole {
        roleName
        permissions
        organizer {
          id
          name
        }
      }
      platformRole {
        roleName
        permissions
      }
    }
  }
`);

export type Account = NonNullable<CurrentUserQuery["currentUser"]>;

const cookieOf = async (name: string): Promise<string | undefined> =>
  (await cookies()).get(name)?.value;

export const guestToken = () => cookieOf(guestCookie);
/** It may be old. findAccount says whose it is. */
export const accountToken = () => cookieOf(accountCookie);

async function keepSession(
  name: string,
  { token, expires }: { token: string; expires: string },
  isSecure: boolean,
): Promise<void> {
  (await cookies()).set(name, token, {
    expires: new Date(expires),
    // Scripts can't read it, and another site can't send it along with a change.
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
  });
}

export const keepAccountSession = (
  session: { token: string; expires: string },
  isSecure: boolean,
): Promise<void> => keepSession(accountCookie, session, isSecure);

export const forgetAccountSession = async (): Promise<void> => {
  (await cookies()).delete(accountCookie);
};

/** The language that someone chose stays for a year. */
export const keepLanguage = async (
  language: string,
  isSecure: boolean,
): Promise<void> => {
  (await cookies()).set("language", language, {
    maxAge: 365 * 24 * 60 * 60,
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
  });
};

/** Gives the visitor a guest session of 7 days, or their own one 7 days again. */
export async function startSession(isSecure: boolean): Promise<void> {
  const token = await guestToken();
  const { startGuestSession } = await askBackend(
    start,
    {},
    { ...(token && { token }), isChange: true },
  );
  await keepSession(guestCookie, startGuestSession, isSecure);
  // A new guest has English. Their emails should come in the language of this browser.
  if ((await cookieOf("language")) === "nl")
    await saveLanguage("nl", startGuestSession.token).catch(() => {});
}

/** Who is signed in, or null. Asked once for each page that we make. */
export const findAccount = cache(async (): Promise<Account | null> => {
  const token = await accountToken();
  if (!token) return null;
  return (await askBackend(who, {}, { token })).currentUser ?? null;
});

/** Whether the customer is the guest of this browser. A shared demo account buys nothing. */
export async function isGuestHere(): Promise<boolean> {
  const account = await findAccount();
  return !account || account.isShared;
}

/** The address of who is signed in with an own account, or null: then a guest acts here. */
export async function ownAccountEmail(): Promise<string | null> {
  const account = await findAccount();
  return account && !account.isShared ? account.email : null;
}

/** The session of whoever buys here: an own account, or else the guest of this browser. */
export const customerToken = async (): Promise<string | undefined> =>
  (await isGuestHere()) ? guestToken() : accountToken();

/** For a change by whoever buys here. */
export async function asCustomerChange(): Promise<{
  isChange: true;
  token?: string;
}> {
  const token = await customerToken();
  return { isChange: true, ...(token && { token }) };
}

/** Someone without a session, or with an old one, has nothing. */
async function askWith<Answer>(
  token: string | undefined,
  ask: (token: string) => Promise<Answer>,
): Promise<Answer | null> {
  if (!token) return null;
  try {
    return await ask(token);
  } catch (error) {
    if (error instanceof BackendRefused && error.code === "unauthenticated")
      return null;
    throw error;
  }
}

export const asCustomer = async <Answer>(
  ask: (token: string) => Promise<Answer>,
): Promise<Answer | null> => askWith(await customerToken(), ask);

export const asGuest = async <Answer>(
  ask: (token: string) => Promise<Answer>,
): Promise<Answer | null> => askWith(await guestToken(), ask);
