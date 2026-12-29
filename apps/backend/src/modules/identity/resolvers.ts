import type { Db } from "../../database.ts";
import type {
  MutationResolvers,
  QueryResolvers,
} from "../../generated/graphql.ts";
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
): Pick<QueryResolvers, "currentUser" | "demoAccounts"> {
  return {
    async currentUser(_parent, _input, caller) {
      const userId = await findDashboardUser(db, caller);
      return userId ? findUser(db, userId) : null;
    },
    demoAccounts: () => findDemoAccounts(db, demoLogins),
  };
}

export function identityChanges(
  db: Db,
): Pick<MutationResolvers, "signIn" | "signOut" | "startGuestSession"> {
  const start = signIn(db);
  return {
    startGuestSession: (_parent, _input, caller) =>
      startGuestSession(db, caller.sessionToken),
    signIn: (_parent, { input }) => start(input),
    async signOut(_parent, _input, caller) {
      if (caller.sessionToken) await endUserSession(db, caller.sessionToken);
      return true;
    },
  };
}
