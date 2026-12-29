import type { Db } from "../../database.ts";
import type {
  MutationResolvers,
  QueryResolvers,
} from "../../generated/graphql.ts";
import {
  changePassword,
  requestPasswordReset,
  resetPassword,
  signUp,
  type AddGuestOrders,
  type SaveResetEmail,
} from "./accounts.ts";
import { setLanguage } from "./language.ts";
import {
  createOrganizer,
  currentPlatformUser,
  findPlatformAccount,
  findPlatformOrganizers,
  setOrganizerBlocked,
  setUserBlocked,
} from "./organizations.ts";
import { hashQueue } from "./passphrase-checks.ts";
import { findDemoAccounts, findUser, type DemoLogin } from "./roles.ts";
import {
  endUserSession,
  findDashboardUser,
  startGuestSession,
} from "./sessions.ts";
import { signIn } from "./sign-in.ts";

export function identityQueries(
  db: Db,
  demoLogins: readonly DemoLogin[],
): Pick<
  QueryResolvers,
  "currentUser" | "demoAccounts" | "platformUser" | "platformOrganizers"
> {
  return {
    async currentUser(_parent, _input, caller) {
      const userId = await findDashboardUser(db, caller);
      return userId ? findUser(db, userId) : null;
    },
    demoAccounts: () => findDemoAccounts(db, demoLogins),
    async platformUser(_parent, { email }, caller) {
      await currentPlatformUser(db, caller, "User.view");
      return (await findPlatformAccount(db, { email })) ?? null;
    },
    async platformOrganizers(_parent, { first, after }, caller) {
      await currentPlatformUser(db, caller, "Organization.view");
      return findPlatformOrganizers(db, first, after);
    },
  };
}

export function identityChanges(
  db: Db,
  options: {
    addGuestOrders: AddGuestOrders;
    saveResetEmail: SaveResetEmail;
    demoLogins: readonly DemoLogin[];
    /** Billing has the settings of the site, and Identity can't call it. */
    siteLanguages: () => Promise<string[]>;
  },
): Pick<
  MutationResolvers,
  | "signIn"
  | "signOut"
  | "startGuestSession"
  | "signUp"
  | "changePassword"
  | "requestPasswordReset"
  | "resetPassword"
  | "createOrganizer"
  | "setLanguage"
  | "blockUser"
  | "unblockUser"
  | "blockOrganizer"
  | "unblockOrganizer"
> {
  const inTurn = hashQueue();
  const demoPasswords = options.demoLogins.map((one) => one.passphrase);
  const enter = signIn(db, inTurn);
  const register = signUp(db, inTurn, options.addGuestOrders, demoPasswords);
  const change = changePassword(db, inTurn, demoPasswords);
  const request = requestPasswordReset(db, options.saveResetEmail);
  const reset = resetPassword(db, inTurn, demoPasswords);
  return {
    startGuestSession: (_parent, _input, caller) =>
      startGuestSession(db, caller.sessionToken),
    signIn: (_parent, { input }, caller) => enter(input, caller),
    async signOut(_parent, _input, caller) {
      if (caller.sessionToken) await endUserSession(db, caller.sessionToken);
      return true;
    },
    signUp: (_parent, { input }, caller) => register(input, caller),
    changePassword: (_parent, { input }, caller) => change(input, caller),
    requestPasswordReset: (_parent, { input }) => request(input.email),
    resetPassword: (_parent, { input }) => reset(input),
    async setLanguage(_parent, { input }, caller) {
      const languages = await options.siteLanguages();
      return setLanguage(db, caller, input.language, languages);
    },
    createOrganizer: (_parent, { input }, caller) =>
      createOrganizer(db, caller, input),
    blockUser: (_parent, { input }, caller) =>
      setUserBlocked(db, caller, input, true),
    unblockUser: (_parent, { input }, caller) =>
      setUserBlocked(db, caller, input, false),
    blockOrganizer: (_parent, { input }, caller) =>
      setOrganizerBlocked(db, caller, input, true),
    unblockOrganizer: (_parent, { input }, caller) =>
      setOrganizerBlocked(db, caller, input, false),
  };
}
