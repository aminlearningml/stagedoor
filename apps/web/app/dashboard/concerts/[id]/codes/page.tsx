import { LinkRow } from "../../../../../components/link-row.tsx";
import { NeedsScript } from "../../../../../components/needs-script.tsx";
import { Status } from "../../../../../components/status.tsx";
import { Table } from "../../../../../components/table.tsx";
import { findCodes, type Code } from "../../../../../lib/organizer.ts";
import { words } from "../../../../../lib/words.ts";
import { ChangeButton } from "../../../change-button.tsx";
import { may } from "../../../work.ts";
import { ConcertFrame, concertPath, findPage } from "../concert-frame.tsx";
import { CodeForm } from "./code-form.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.tabs.codes,
});

export default async function CodesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { work, concert } = await findPage(id, `${concertPath(id)}/codes`);
  const t = await words();
  const o = t.organizer.codes;
  const codes = may(work.role, "DiscountCode.edit")
    ? await findCodes(concert.id)
    : null;
  const canChange = !concert.isExample;

  const off = (code: Code) =>
    code.kind === "percentage"
      ? `${code.value}%`
      : t.price(code.value, concert.priceCurrency);

  return (
    <ConcertFrame t={t} work={work} concert={concert} tab="codes">
      {!codes ? (
        <p>{o.forbidden}</p>
      ) : codes.length === 0 ? (
        <p>{o.none}</p>
      ) : (
        <Table
          label={o.label}
          columns={[
            o.columns.code,
            o.columns.off,
            o.columns.used,
            o.columns.until,
            o.columns.status,
          ]}
          rows={codes.map((code) => ({
            id: code.id,
            cells: [
              <strong key="code">{code.code}</strong>,
              off(code),
              o.used(code.uses, code.maximumUses),
              code.validThrough
                ? t.day(code.validThrough, concert.location.timeZone)
                : o.untilStart,
              <LinkRow key="status">
                {code.discountStatus === "paused" ? (
                  <Status tone="warning">{t.organizer.paused}</Status>
                ) : (
                  <Status tone="good">{o.works}</Status>
                )}
                {canChange && (
                  <NeedsScript>
                    {code.discountStatus === "paused" ? (
                      <ChangeButton
                        change="resume-code"
                        body={{ discountCodeId: code.id }}
                        label={o.resumeCode(code.code)}
                      >
                        {o.resume}
                      </ChangeButton>
                    ) : (
                      <ChangeButton
                        change="pause-code"
                        body={{ discountCodeId: code.id }}
                        label={o.pauseCode(code.code)}
                      >
                        {o.pause}
                      </ChangeButton>
                    )}
                  </NeedsScript>
                )}
              </LinkRow>,
            ],
          }))}
        />
      )}
      {codes && canChange && (
        <NeedsScript>
          <h2>{o.newTitle}</h2>
          <CodeForm
            musicEventId={concert.id}
            currency={concert.priceCurrency}
            timeZone={concert.location.timeZone}
          />
        </NeedsScript>
      )}
    </ConcertFrame>
  );
}
