import { productName } from "../../lib/product.ts";
import { Logo } from "../../components/logo.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { RowList } from "../../components/row-list.tsx";
import { Status } from "../../components/status.tsx";
import { ThemeSample } from "../../components/theme-sample.tsx";

export const metadata = { title: `Components · ${productName}` };

// Every component in all its variants (rule D9).
export default function ComponentsPage() {
  return (
    <PageFrame title="Components">
      {(["light", "dark"] as const).map((theme) => (
        <ThemeSample key={theme} theme={theme}>
          <Logo />
          <RowList
            rows={[
              { label: "Good", value: <Status tone="good">Works</Status> },
              {
                label: "Warning",
                value: <Status tone="warning">Few left</Status>,
              },
              { label: "Bad", value: <Status tone="bad">Sold out</Status> },
              { label: "Quiet", value: <Status tone="quiet">Unknown</Status> },
            ]}
          />
        </ThemeSample>
      ))}
    </PageFrame>
  );
}
