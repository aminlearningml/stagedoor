import { ConcertDrawing } from "../../components/concert-drawing.tsx";
import { DemoBand } from "../../components/demo-band.tsx";
import { Message } from "../../components/message.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { ZoneNote } from "../../components/zone-note.tsx";
import { Logo } from "../../components/logo.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { RowList } from "../../components/row-list.tsx";
import { Status } from "../../components/status.tsx";
import { ThemeSample } from "../../components/theme-sample.tsx";

export const metadata = { title: "Components" };

// Every component in all its variants (rule D9).
export default function ComponentsPage() {
  return (
    <PageFrame title="Components">
      {(["light", "dark"] as const).map((theme) => (
        <ThemeSample key={theme} theme={theme}>
          <Logo />
          <DemoBand />
          <ConcertDrawing seed="0199b3f0-0000-7000-8000-000000000001" />
          <Message>
            <p>We can&apos;t find this concert.</p>
            <TextLink href="/">All concerts</TextLink>
          </Message>
          <p>
            Doors open at 19:30 <ZoneNote timeZone="Pacific/Auckland" />
          </p>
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
