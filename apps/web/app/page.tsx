import { PageFrame } from "../components/page-frame.tsx";
import { RowList } from "../components/row-list.tsx";
import { Status, type Tone } from "../components/status.tsx";
import {
  systemStatus,
  type Status as PartStatus,
} from "../lib/system-status.ts";
import { productName } from "../lib/product.ts";

// Asked on every visit. A saved copy would show how things were, not how they are.
export const dynamic = "force-dynamic";

const shown: Record<PartStatus, { tone: Tone; words: string }> = {
  works: { tone: "good", words: "Works" },
  broken: { tone: "bad", words: "Doesn't work" },
  unknown: { tone: "quiet", words: "Unknown" },
};

export const metadata = { title: `System status · ${productName}` };

export default async function StatusPage() {
  const backendUrl = process.env["BACKEND_URL"];
  if (!backendUrl) throw new Error("The setting BACKEND_URL is missing");
  const parts = await systemStatus(backendUrl);
  return (
    <PageFrame title="System status">
      <RowList
        rows={parts.map(({ label, status }) => ({
          label,
          value: (
            <Status tone={shown[status].tone}>{shown[status].words}</Status>
          ),
        }))}
      />
    </PageFrame>
  );
}
