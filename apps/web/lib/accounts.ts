import { graphql } from "../generated/index.ts";
import type {
  ChangePasswordInput,
  CreateOrganizerInput,
  DemoAccountsQuery,
  RequestPasswordResetInput,
  ResetPasswordInput,
  SignInInput,
  SignUpInput,
} from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { linkCookie } from "./link-cookie.ts";
import {
  accountToken,
  forgetAccountSession,
  guestToken,
  keepAccountSession,
  startSession,
} from "./session.ts";

const demo = graphql(`
  query DemoAccounts {
    demoAccounts {
      name
      email
      passphrase
      roleName
      organizer {
        name
      }
    }
  }
`);

const enter = graphql(`
  mutation SignIn($input: SignInInput!) {
    signIn(input: $input) {
      token
      expires
    }
  }
`);

const join = graphql(`
  mutation SignUp($input: SignUpInput!) {
    signUp(input: $input) {
      token
      expires
    }
  }
`);

const leave = graphql(`
  mutation SignOut {
    signOut
  }
`);

const change = graphql(`
  mutation ChangePassword($input: ChangePasswordInput!) {
    changePassword(input: $input)
  }
`);

const askForLink = graphql(`
  mutation RequestPasswordReset($input: RequestPasswordResetInput!) {
    requestPasswordReset(input: $input)
  }
`);

const reset = graphql(`
  mutation ResetPassword($input: ResetPasswordInput!) {
    resetPassword(input: $input)
  }
`);

const organize = graphql(`
  mutation CreateOrganizer($input: CreateOrganizerInput!) {
    createOrganizer(input: $input) {
      id
    }
  }
`);

export type DemoAccount = DemoAccountsQuery["demoAccounts"][number];

export const findDemoAccounts = async (): Promise<DemoAccount[]> =>
  (await askBackend(demo, {})).demoAccounts;

/** The guest signs in or up, so the browser of this guest knows the account (RFC-005). */
const asGuestChange = async () => {
  const token = await guestToken();
  return { isChange: true, ...(token && { token }) };
};

const asAccountChange = async () => {
  const token = await accountToken();
  return { isChange: true, ...(token && { token }) };
};

export async function signIn(
  input: SignInInput,
  isSecure: boolean,
): Promise<void> {
  const answer = await askBackend(enter, { input }, await asGuestChange());
  await keepAccountSession(answer.signIn, isSecure);
}

/** Needs a guest session, which startGuest gives to the browser. */
export async function signUp(
  input: SignUpInput,
  isSecure: boolean,
): Promise<void> {
  const answer = await askBackend(join, { input }, await asGuestChange());
  await keepAccountSession(answer.signUp, isSecure);
  try {
    // The guest now lasts 90 days, for the emails about a new password. So must its cookie.
    await startSession(isSecure);
  } catch {
    // The account is there, and that is what counts. lib/backend.ts logged why.
  }
}

export async function signOut(): Promise<void> {
  try {
    await askBackend(leave, {}, await asAccountChange());
  } catch {
    // The token is gone from this browser anyway, and ends by itself within 12 hours.
  }
  await forgetAccountSession();
}

export const changePassword = async (
  input: ChangePasswordInput,
): Promise<void> => {
  await askBackend(change, { input }, await asAccountChange());
};

export const requestPasswordReset = async (
  input: RequestPasswordResetInput,
): Promise<void> => {
  await askBackend(askForLink, { input }, { isChange: true });
};

export const createOrganizer = async (
  input: CreateOrganizerInput,
): Promise<void> => {
  await askBackend(organize, { input }, await asAccountChange());
};

const resetPath = "/reset-password";
const resetCookie = linkCookie("resetCode");

/** Takes the code out of the address of the link, and goes on to the page with the form. */
export const keepResetCode = (request: Request): Promise<Response> =>
  resetCookie.keep(request, {
    path: resetPath,
    location: `${resetPath}/new`,
  });

/** The code comes from the cookie, so our own scripts never see it. */
export async function resetPassword(
  newPassphrase: ResetPasswordInput["newPassphrase"],
): Promise<void> {
  const code = (await resetCookie.read()) ?? "none";
  await askBackend(
    reset,
    { input: { code, newPassphrase } },
    { isChange: true },
  );
  await resetCookie.forget(resetPath);
}
