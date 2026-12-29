import { LinkRow } from "../../../components/link-row.tsx";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { Status } from "../../../components/status.tsx";
import { Table } from "../../../components/table.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { findTeam } from "../../../lib/organizer.ts";
import { words } from "../../../lib/words.ts";
import { ChangeButton } from "../change-button.tsx";
import { Frame } from "../frame.tsx";
import { findWork, may } from "../work.ts";
import { InviteForm } from "./invite-form.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.team.title,
});

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ organizer?: string }>;
}) {
  const work = await findWork(
    "/dashboard/team",
    (await searchParams).organizer,
  );
  const t = await words();
  const o = t.organizer.team;
  const { account, role } = work;
  const organizerId = role.organizer.id;
  const team =
    may(role, "OrganizationRole.edit") && !account.isShared
      ? await findTeam(organizerId)
      : null;

  if (!team)
    return (
      <Frame t={t} work={work} section="team" title={o.title}>
        <Message>
          <p>{account.isShared ? o.demo : o.onlyOwner}</p>
          {account.isShared && (
            <TextLink href="/sign-up">{t.organizer.createAccount}</TextLink>
          )}
        </Message>
        {!account.isShared && !work.isVisit && role.roleName !== "owner" && (
          <NeedsScript>
            <LinkRow>
              <ChangeButton
                change="leave"
                body={{ organizerId }}
                variant="danger"
                sure={{
                  question: o.leaveSure(role.organizer.name),
                  yes: o.leaveYes,
                }}
                then="/account"
              >
                {o.leave}
              </ChangeButton>
            </LinkRow>
          </NeedsScript>
        )}
      </Frame>
    );

  const open = team.invitations.filter(
    (one) => one.invitationStatus === "open",
  );
  return (
    <Frame t={t} work={work} section="team" title={o.title}>
      <p>{o.intro}</p>
      <Table
        label={o.title}
        columns={[
          o.columns.name,
          o.columns.role,
          o.columns.since,
          o.columns.change,
        ]}
        rows={team.members.map((one) => ({
          id: one.id,
          cells: [
            <strong key="name">{one.name}</strong>,
            t.account.roles[one.roleName] ?? one.roleName,
            <LocalTime key="since" moment={one.dateJoined} hasDay />,
            one.roleName !== "owner" && (
              <NeedsScript key="remove">
                <ChangeButton
                  change="remove-member"
                  body={{ organizerId, memberId: one.id }}
                  label={o.removeOf(one.name)}
                  variant="danger"
                  sure={{ question: o.removeSure(one.name), yes: o.remove }}
                >
                  {o.remove}
                </ChangeButton>
              </NeedsScript>
            ),
          ],
        }))}
      />
      <NeedsScript
        otherwise={
          <Message>
            <p>{t.common.needsScript}</p>
          </Message>
        }
      >
        <h2>{o.addTitle}</h2>
        <InviteForm
          organizerId={organizerId}
          closedIds={team.invitations
            .filter((one) => one.invitationStatus !== "open")
            .map((one) => one.id)}
        />
      </NeedsScript>
      {open.length > 0 && (
        <>
          <h2>{o.links}</h2>
          <Table
            label={o.links}
            columns={[o.linkColumns.for, o.linkColumns.status]}
            rows={open.map((one) => ({
              id: one.id,
              cells: [
                <strong key="for">{one.label}</strong>,
                <LinkRow key="status">
                  <Status tone="warning">
                    {t.organizer.share.openUntil}{" "}
                    <LocalTime moment={one.expires} hasDay />
                  </Status>
                  <NeedsScript>
                    <ChangeButton
                      change="withdraw-invitation"
                      body={{ teamInvitationId: one.id }}
                      label={t.organizer.share.takeBackOf(one.label)}
                    >
                      {t.organizer.share.takeBack}
                    </ChangeButton>
                  </NeedsScript>
                </LinkRow>,
              ],
            }))}
          />
        </>
      )}
    </Frame>
  );
}
