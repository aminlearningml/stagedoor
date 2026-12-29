import { redirect } from "next/navigation";
import { findOrganizerName } from "../../lib/admin.ts";
import { signInPath } from "../../lib/next-path.ts";
import { findAccount, type Account } from "../../lib/session.ts";

export type Role = Account["organizationRole"][number];

export interface Work {
  account: Account;
  role: Role;
  /** Support or admin looks at an organiser that they don't work for. */
  isVisit: boolean;
}

export const may = (role: Role, permission: string): boolean =>
  role.permissions.includes(permission);

/** A shared demo account changes nothing of an organiser, unless it is one of ours (RFC-006). */
export const isBarred = ({ account, isVisit }: Work): boolean =>
  account.isShared && !isVisit;

/** Someone without a session signs in first. */
export async function requireAccount(path: string): Promise<Account> {
  const account = await findAccount();
  if (!account) redirect(signInPath(path));
  return account;
}

/**
 * Who is looking, and for which organiser: the one of the address, or else their first. Someone
 * without a session signs in first, and someone without an organiser can start one. Support and
 * admin may look at every organiser.
 */
export async function findWork(
  path: string,
  organizerId?: string,
): Promise<Work> {
  const account = await requireAccount(path);
  const own = account.organizationRole.find(
    (one) => one.organizer.id === organizerId,
  );
  if (own) return { account, role: own, isVisit: false };
  const { platformRole } = account;
  if (platformRole && organizerId) {
    const name = await findOrganizerName(organizerId);
    return {
      account,
      role: {
        organizer: { id: organizerId, name },
        roleName: platformRole.roleName,
        permissions: platformRole.permissions,
      },
      isVisit: true,
    };
  }
  const [first] = account.organizationRole;
  if (!first) redirect(platformRole ? "/admin/organisers" : "/account");
  return { account, role: first, isVisit: false };
}
