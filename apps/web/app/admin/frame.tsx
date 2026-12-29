import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DashboardFrame } from "../../components/dashboard-frame.tsx";
import { Message } from "../../components/message.tsx";
import type { Account } from "../../lib/session.ts";
import type { Words } from "../../lib/texts/index.ts";
import { words } from "../../lib/words.ts";
import { SignOut } from "../account/sign-out.tsx";
import { requireAccount } from "../dashboard/work.ts";

const sections = {
  refunds: { href: "/admin/refunds", permission: "RefundRequest.review" },
  find: { href: "/admin/accounts", permission: "User.view" },
  organisers: { href: "/admin/organisers", permission: "Organization.view" },
  fees: { href: "/admin/fees", permission: "PlatformSettings.view" },
} as const;

export type Section = keyof typeof sections;

export interface AdminWork {
  t: Words;
  account: Account;
  may: (permission: string) => boolean;
  section: Section;
}

/** Only for support and admin. Anyone else goes to their own account. */
export async function findAdmin(section: Section): Promise<AdminWork> {
  const account = await requireAccount(sections[section].href);
  const role = account.platformRole;
  if (!role) redirect("/account");
  return {
    t: await words(),
    account,
    may: (permission) => role.permissions.includes(permission),
    section,
  };
}

/**
 * The frame of a page of Stagedoor, with the menu of what this role may open. A role without the
 * permission of this page gets a line that says so, and nothing else.
 */
export function AdminFrame({
  work: { t, account, may, section },
  title,
  children,
}: {
  work: AdminWork;
  title: string;
  children?: ReactNode;
}) {
  const roleName = account.platformRole!.roleName;
  return (
    <DashboardFrame
      organizerName={t.productName}
      who={t.organizer.who(account.name, t.account.roles[roleName] ?? roleName)}
      current={sections[section].href}
      links={(Object.keys(sections) as Section[])
        .filter((one) => may(sections[one].permission))
        .map((one) => ({ href: sections[one].href, name: t.admin.menu[one] }))}
      signOut={<SignOut />}
      title={title}
    >
      {may(sections[section].permission) ? (
        children
      ) : (
        <Message>
          <p>{t.admin.forbidden}</p>
        </Message>
      )}
    </DashboardFrame>
  );
}

export const allowed = (work: AdminWork): boolean =>
  work.may(sections[work.section].permission);
