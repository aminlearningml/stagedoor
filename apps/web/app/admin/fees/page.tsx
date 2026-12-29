import { Column, Columns } from "../../../components/columns.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { Table } from "../../../components/table.tsx";
import { findFees, findIncome, type Fees } from "../../../lib/admin.ts";
import type { Words } from "../../../lib/texts/index.ts";
import { words } from "../../../lib/words.ts";
import { ChangeButton } from "../../dashboard/change-button.tsx";
import { AdminFrame, allowed, findAdmin } from "../frame.tsx";
import { FeeForm, PromotionForm } from "./forms.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).admin.fees.title,
});

export default async function FeesPage() {
  const work = await findAdmin("fees");
  const { t } = work;
  const f = t.admin.fees;
  if (!allowed(work)) return <AdminFrame work={work} title={f.title} />;
  const { platformSettings: settings, feePromotions } = await findFees();
  const income = work.may("PlatformIncome.view") ? await findIncome() : null;
  const mayEdit = work.may("PlatformSettings.edit");
  const amounts = settings.currencyFees
    .map((one) => t.price(one.feeInCents, one.priceCurrency))
    .join(" / ");

  return (
    <AdminFrame work={work} title={f.title}>
      <Columns>
        <Column isMain>
          <h2>{f.ours}</h2>
          <p>
            {f.now(
              new Intl.NumberFormat(t.locale).format(
                settings.feeBasisPoints / 100,
              ),
              amounts,
            )}
          </p>
          {mayEdit && (
            <NeedsScript>
              <FeeForm key={settings.version} settings={settings} />
            </NeedsScript>
          )}
          <p>{f.keeps}</p>
        </Column>
        {income && (
          <Column>
            <h2>{f.earned}</h2>
            {income.length === 0 ? (
              <p>{f.nothingEarned}</p>
            ) : (
              <RowList
                rows={income.map((one) => ({
                  label: one.priceCurrency,
                  value: t.price(one.feesInCents, one.priceCurrency),
                }))}
              />
            )}
            <p>{f.without}</p>
          </Column>
        )}
      </Columns>
      <h2>{f.promotions}</h2>
      {feePromotions.length === 0 ? (
        <p>{f.noPromotions}</p>
      ) : (
        <Table
          label={f.promotions}
          columns={[
            f.columns.name,
            f.columns.off,
            f.columns.from,
            f.columns.until,
            f.columns.change,
          ]}
          rows={feePromotions.map((one) => promotionRow(t, one, mayEdit))}
        />
      )}
      {mayEdit && (
        <>
          <h2>{f.new}</h2>
          <NeedsScript>
            <PromotionForm
              currencies={settings.currencyFees.map((one) => one.priceCurrency)}
            />
          </NeedsScript>
        </>
      )}
    </AdminFrame>
  );
}

function promotionRow(
  t: Words,
  promotion: Fees["feePromotions"][number],
  mayEdit: boolean,
) {
  const f = t.admin.fees;
  const { id, name, kind, value, priceCurrency, validFrom } = promotion;
  const { validThrough, dateEnded } = promotion;
  const isOver = Boolean(dateEnded) || Date.parse(validThrough) <= Date.now();
  // The days are those of UTC, as the form takes them. The last moment is not a day more.
  const day = (moment: string | number) =>
    t.day(new Date(moment).toISOString(), "UTC");
  return {
    id,
    cells: [
      <strong key="name">{name}</strong>,
      kind === "percentage"
        ? f.percentOff(value)
        : f.amountOff(t.price(value, priceCurrency!)),
      day(validFrom),
      day(Date.parse(validThrough) - 1),
      isOver ? (
        f.ended
      ) : mayEdit ? (
        <NeedsScript key="end">
          <ChangeButton
            area="admin"
            change="end-promotion"
            body={{ id }}
            label={f.endOf(name)}
            variant="danger"
            sure={{ question: f.endSure(name), yes: f.endYes }}
          >
            {f.end}
          </ChangeButton>
        </NeedsScript>
      ) : (
        ""
      ),
    ],
  };
}
