"use client";
import { useState } from "react";
import { Checkbox } from "../../../components/checkbox.tsx";
import { Select } from "../../../components/select.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import type { Fees } from "../../../lib/admin.ts";
import { ChangeButton } from "../../dashboard/change-button.tsx";

const written = (hundredths: number) => (hundredths / 100).toFixed(2);

/** Our fee and the languages of the website. One version, so they change together. */
export function FeeForm({ settings }: { settings: Fees["platformSettings"] }) {
  const t = useWords().admin;
  const f = t.fees;
  const [percentage, setPercentage] = useState(
    written(settings.feeBasisPoints),
  );
  const [amounts, setAmounts] = useState(() =>
    Object.fromEntries(
      settings.currencyFees.map((one) => [
        one.priceCurrency,
        written(one.feeInCents),
      ]),
    ),
  );
  const [isDutch, setDutch] = useState(settings.languages.includes("nl"));
  const [reason, setReason] = useState("");
  return (
    <>
      <TextField
        label={f.percentage}
        value={percentage}
        onChange={setPercentage}
        inputMode="decimal"
      />
      {Object.entries(amounts).map(([currency, value]) => (
        <TextField
          key={currency}
          label={f.fixed(currency)}
          value={value}
          onChange={(next) => setAmounts({ ...amounts, [currency]: next })}
          inputMode="decimal"
        />
      ))}
      <p>{f.languages}</p>
      <p>{f.english}</p>
      <Checkbox label={f.dutch} isChecked={isDutch} onChange={setDutch} />
      <TextField label={t.why} value={reason} onChange={setReason} />
      <ChangeButton
        area="admin"
        change="change-fees"
        variant="primary"
        body={{
          version: settings.version,
          percentage,
          fees: amounts,
          languages: isDutch ? ["en", "nl"] : ["en"],
          reason,
        }}
      >
        {f.change}
      </ChangeButton>
    </>
  );
}

export function PromotionForm({ currencies }: { currencies: string[] }) {
  const f = useWords().admin.fees;
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"percentage" | "amount">("percentage");
  const [value, setValue] = useState("");
  const [priceCurrency, setCurrency] = useState(currencies[0] ?? "");
  const [validFrom, setFrom] = useState("");
  const [validThrough, setThrough] = useState("");
  return (
    <>
      <TextField label={f.name} value={name} onChange={setName} />
      <Select
        label={f.kind}
        value={kind}
        onChange={setKind}
        options={(["percentage", "amount"] as const).map((one) => ({
          value: one,
          label: f.kinds[one],
        }))}
      />
      <TextField
        label={f.value}
        value={value}
        onChange={setValue}
        inputMode="decimal"
      />
      {kind === "amount" && (
        <Select
          label={f.currency}
          value={priceCurrency}
          onChange={setCurrency}
          options={currencies.map((one) => ({ value: one, label: one }))}
        />
      )}
      <TextField
        label={f.validFrom}
        value={validFrom}
        onChange={setFrom}
        type="date"
      />
      <TextField
        label={f.validThrough}
        value={validThrough}
        onChange={setThrough}
        type="date"
      />
      <ChangeButton
        area="admin"
        change="start-promotion"
        body={{ name, kind, value, priceCurrency, validFrom, validThrough }}
      >
        {f.start}
      </ChangeButton>
    </>
  );
}
