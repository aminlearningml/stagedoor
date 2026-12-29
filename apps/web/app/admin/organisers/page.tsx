import { NeedsScript } from "../../../components/needs-script.tsx";
import { Status } from "../../../components/status.tsx";
import { Table } from "../../../components/table.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { findOrganisers } from "../../../lib/admin.ts";
import { words } from "../../../lib/words.ts";
import { concertsPath } from "../../dashboard/frame.tsx";
import { AdminFrame, allowed, findAdmin } from "../frame.tsx";
import { ReasonButton } from "../reason-button.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).admin.organisers.title,
});

export default async function OrganisersPage({
  searchParams,
}: {
  searchParams: Promise<{ after?: string }>;
}) {
  const work = await findAdmin("organisers");
  const { t } = work;
  const o = t.admin.organisers;
  if (!allowed(work)) return <AdminFrame work={work} title={o.title} />;
  const { organizers, nextCursor } = await findOrganisers(
    (await searchParams).after,
  );
  const mayBlock = work.may("Organization.block");
  return (
    <AdminFrame work={work} title={o.title}>
      <p>{o.intro}</p>
      {organizers.length === 0 ? (
        <p>{o.none}</p>
      ) : (
        <Table
          label={o.title}
          columns={[
            o.columns.name,
            o.columns.since,
            o.columns.status,
            ...(mayBlock ? [o.columns.change] : []),
          ]}
          rows={organizers.map(({ id, name, dateCreated, isBlocked }) => ({
            id,
            cells: [
              <TextLink key="name" href={concertsPath(id)}>
                {name}
              </TextLink>,
              t.day(dateCreated, "Europe/Amsterdam"),
              <Status key="status" tone={isBlocked ? "bad" : "good"}>
                {isBlocked ? o.blocked : o.active}
              </Status>,
              ...(mayBlock
                ? [
                    <NeedsScript key="change">
                      <ReasonButton
                        key={String(isBlocked)}
                        change={
                          isBlocked ? "unblock-organizer" : "block-organizer"
                        }
                        body={{ id }}
                        label={isBlocked ? o.unblockOf(name) : o.blockOf(name)}
                        variant={isBlocked ? "secondary" : "danger"}
                      >
                        {isBlocked ? o.unblock : o.block}
                      </ReasonButton>
                    </NeedsScript>,
                  ]
                : []),
            ],
          }))}
        />
      )}
      {nextCursor && (
        <TextLink
          href={`/admin/organisers?after=${encodeURIComponent(nextCursor)}`}
        >
          {t.organizer.older}
        </TextLink>
      )}
    </AdminFrame>
  );
}
