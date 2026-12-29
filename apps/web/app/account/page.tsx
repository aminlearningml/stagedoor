import { redirect } from "next/navigation";
import { ButtonLink } from "../../components/button.tsx";
import { Message } from "../../components/message.tsx";
import { NeedsScript } from "../../components/needs-script.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { RowList } from "../../components/row-list.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { signInPath } from "../../lib/next-path.ts";
import { findAccount, type Account } from "../../lib/session.ts";
import type { Words } from "../../lib/texts/index.ts";
import { words } from "../../lib/words.ts";
import { ChangePassword } from "./change-password.tsx";
import { SignOut } from "./sign-out.tsx";
import { StartOrganizer } from "./start-organizer.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).account.title,
});

export default async function AccountPage() {
  const t = await words();
  const found = await load();
  if (found === null) redirect(signInPath("/account"));
  if (found === "unavailable")
    return (
      <PageFrame title={t.account.title}>
        <Message>
          <p>{t.account.unavailable}</p>
        </Message>
      </PageFrame>
    );
  const ownsOne = found.organizationRole.some(
    (role) => role.roleName === "owner",
  );
  return (
    <PageFrame title={found.name}>
      <p>{found.email}</p>
      <NeedsScript
        otherwise={
          <Message>
            <p>{t.common.needsScript}</p>
          </Message>
        }
      >
        <SignOut />
      </NeedsScript>
      {found.isShared && (
        <Message>
          <h2>{t.account.sharedTitle}</h2>
          <p>{t.account.sharedText}</p>
          <TextLink href="/sign-up">{t.account.createLink}</TextLink>
        </Message>
      )}
      <Work t={t} account={found} />
      {!found.isShared && (
        <NeedsScript>
          {!ownsOne && <StartOrganizer />}
          <ChangePassword />
        </NeedsScript>
      )}
    </PageFrame>
  );
}

/** For whom this account works, if for anybody. */
function Work({ t, account }: { t: Words; account: Account }) {
  const role = (name: string) => t.account.roles[name] ?? name;
  const rows = [
    ...account.organizationRole.map(({ organizer, roleName }) => ({
      id: organizer.id,
      label: organizer.name,
      value: <span>{role(roleName)}</span>,
    })),
    ...(account.platformRole
      ? [
          {
            id: "platform",
            label: t.productName,
            value: <span>{role(account.platformRole.roleName)}</span>,
          },
        ]
      : []),
  ];
  if (rows.length === 0) return null;
  return (
    <>
      <h2>{t.account.workTitle}</h2>
      <RowList rows={rows} />
      {account.platformRole && (
        <ButtonLink href="/admin" variant="secondary">
          {t.account.adminLink}
        </ButtonLink>
      )}
      {account.organizationRole.length > 0 && (
        <ButtonLink href="/dashboard" variant="secondary">
          {t.account.dashboardLink}
        </ButtonLink>
      )}
    </>
  );
}

async function load() {
  try {
    return await findAccount();
  } catch {
    return "unavailable" as const;
  }
}
