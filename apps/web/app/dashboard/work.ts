import { redirect } from "next/navigation";
import { signInPath } from "../../lib/next-path.ts";
import { findAccount, type Account } from "../../lib/session.ts";

export type Role = Account["organizationRole"][number];

export interface Work {
  account: Account;
  role: Role;
}

export const may = (role: Role, permission: string): boolean =>
  role.permissions.includes(permission);

/**
 * Who is looking, and for which organiser: the one of the address, or else their first. Someone
 * without a session signs in first, and someone without an organiser can start one.
 */
export async function findWork(
  path: string,
  organizerId?: string,
): Promise<Work> {
  const account = await findAccount();
  if (!account) redirect(signInPath(path));
  const role =
    account.organizationRole.find((one) => one.organizer.id === organizerId) ??
    account.organizationRole[0];
  if (!role) redirect("/account");
  return { account, role };
}
