import { ButtonLink } from "../../../components/button.tsx";
import { LinkRow } from "../../../components/link-row.tsx";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { teamLink, teamPath } from "../../../lib/links.ts";
import { signInPath } from "../../../lib/next-path.ts";
import { findAccount } from "../../../lib/session.ts";
import { words } from "../../../lib/words.ts";
import { JoinTeam } from "./join-team.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).join.title,
});

const here = `${teamPath}/team`;

/** For whom someone with a link can work, before they decide. */
export default async function JoinPage() {
  const t = await words();
  const loaded = await load();
  if (loaded === null || loaded === "unavailable")
    return (
      <PageFrame title={t.join.title}>
        <Message>
          <p>{loaded ? t.forYou.unavailable : t.join.dead}</p>
          {!loaded && (
            <TextLink href="/dashboard">{t.account.dashboardLink}</TextLink>
          )}
        </Message>
      </PageFrame>
    );
  const { found, mark, account } = loaded;
  const { organizerName, roleName } = found;
  return (
    <PageFrame
      title={t.join.workFor(organizerName)}
      above={
        <p>
          <Status tone="warning">
            {t.join.until} <LocalTime moment={found.expires} hasDay />
          </Status>
        </p>
      }
    >
      <p>
        {t.join.asks(
          organizerName,
          (t.account.roles[roleName] ?? roleName).toLowerCase(),
        )}
      </p>
      {account && !account.isShared ? (
        <>
          <p>{t.join.as(account.name)}</p>
          <NeedsScript
            otherwise={
              <Message>
                <p>{t.common.needsScript}</p>
              </Message>
            }
          >
            <JoinTeam mark={mark} accountEmail={account.email} />
          </NeedsScript>
        </>
      ) : (
        <>
          <p>{account ? t.join.shared : t.join.ownAccount}</p>
          <LinkRow>
            <ButtonLink
              href={`/sign-up?${new URLSearchParams({ next: here })}`}
            >
              {t.account.createLink}
            </ButtonLink>
            <ButtonLink href={signInPath(here)} variant="secondary">
              {t.account.signIn}
            </ButtonLink>
          </LinkRow>
        </>
      )}
      <p>{t.join.leave}</p>
    </PageFrame>
  );
}

async function load() {
  try {
    const link = await teamLink.look();
    return link && { ...link, account: await findAccount() };
  } catch {
    return "unavailable" as const;
  }
}
