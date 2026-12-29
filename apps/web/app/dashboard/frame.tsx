import type { ReactNode } from "react";
import { DashboardFrame } from "../../components/dashboard-frame.tsx";
import type { Words } from "../../lib/texts/index.ts";
import { SignOut } from "../account/sign-out.tsx";
import { may, type Work } from "./work.ts";

export const concertsPath = (organizerId: string) =>
  `/dashboard?organizer=${organizerId}`;
export const requestsPath = (organizerId: string) =>
  `/dashboard/requests?organizer=${organizerId}`;

export const teamPagePath = (organizerId: string) =>
  `/dashboard/team?organizer=${organizerId}`;
export const moneyPath = (organizerId: string) =>
  `/dashboard/money?organizer=${organizerId}`;

const paths = {
  concerts: concertsPath,
  requests: requestsPath,
  team: teamPagePath,
  money: moneyPath,
};

/** The frame of an organiser page, with the menu of what this role may open. */
export function Frame({
  t,
  work: { account, role, isVisit },
  section = "concerts",
  title,
  aside,
  children,
}: {
  t: Words;
  work: Work;
  section?: keyof typeof paths;
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { id, name } = role.organizer;
  return (
    <DashboardFrame
      organizerName={name}
      who={t.organizer.who(
        account.name,
        t.account.roles[role.roleName] ?? role.roleName,
      )}
      current={paths[section](id)}
      links={[
        { href: concertsPath(id), name: t.organizer.concerts },
        ...(may(role, "RefundRequest.decide")
          ? [{ href: requestsPath(id), name: t.organizer.requestsMenu }]
          : []),
        // Also for an event manager, who can leave the team there.
        ...(isVisit
          ? []
          : [{ href: teamPagePath(id), name: t.organizer.teamMenu }]),
        ...(may(role, "Payout.view")
          ? [{ href: moneyPath(id), name: t.organizer.moneyMenu }]
          : []),
        ...(account.platformRole
          ? [{ href: "/admin/organisers", name: t.productName }]
          : []),
        ...account.organizationRole
          .filter((other) => other.organizer.id !== id)
          .map(({ organizer }) => ({
            href: concertsPath(organizer.id),
            name: t.organizer.switchTo(organizer.name),
          })),
      ]}
      signOut={<SignOut />}
      title={title}
      aside={aside}
    >
      {children}
    </DashboardFrame>
  );
}
