import { Button } from "../../components/button.tsx";
import { ConcertList, ConcertRow } from "../../components/concert-row.tsx";
import { ConcertOrders } from "../../components/concert-orders.tsx";
import { SearchField } from "../../components/search-field.tsx";
import { ConcertDrawing } from "../../components/concert-drawing.tsx";
import { DemoBand } from "../../components/demo-band.tsx";
import { EmailFrame } from "../../components/email-frame.tsx";
import { LocalTime } from "../../components/local-time.tsx";
import { Message } from "../../components/message.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { ZoneNote } from "../../components/zone-note.tsx";
import { Logo } from "../../components/logo.tsx";
import { NeedsScript } from "../../components/needs-script.tsx";
import { OrderSummary } from "../../components/order-summary.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { RowList } from "../../components/row-list.tsx";
import { Status } from "../../components/status.tsx";
import { ThemeSample } from "../../components/theme-sample.tsx";
import { FieldSamples } from "./field-samples.tsx";
import { StepperSample } from "./stepper-sample.tsx";

export const metadata = { title: "Components" };

// Every component in all its variants (rule D9).
export default function ComponentsPage() {
  return (
    <PageFrame title="Components">
      {(["light", "dark"] as const).map((theme) => (
        <ThemeSample key={theme} theme={theme}>
          <Logo />
          <DemoBand />
          <SearchField
            action="/"
            name="search"
            label="Name, artist, venue or city"
            submit="Search"
          />
          <p>
            <Button>Primary</Button>{" "}
            <Button variant="secondary">Secondary</Button>{" "}
            <Button isDisabled>Disabled</Button> <Button isPending>Busy</Button>
          </p>
          <ConcertList>
            <ConcertRow
              href="/"
              seed="0199b3f0-0000-7000-8000-000000000002"
              name="Néon Sauvage"
              lines={["Saturday 10 July 2027", "Paradiso, Amsterdam"]}
              label={<Status tone="bad">Sold out</Status>}
              price="From €27.50"
            />
          </ConcertList>
          <ConcertOrders
            seed="0199b3f0-0000-7000-8000-000000000003"
            name="Amber Hollow"
            lines={["Sunday 11 July 2027", "3 tickets paid, 1 ticket held"]}
            orders={[
              {
                href: "/orders",
                tickets: "1 ticket",
                label: <Status tone="warning">Held, not paid yet</Status>,
                price: "€27.50",
              },
              {
                href: "/orders?after=1",
                tickets: "3 tickets",
                label: <Status tone="good">Paid</Status>,
                price: "€82.50",
              },
            ]}
          />
          <ConcertDrawing seed="0199b3f0-0000-7000-8000-000000000001" />
          <Message>
            <p>We can&apos;t find this concert.</p>
            <TextLink href="/">All concerts</TextLink>
          </Message>
          <p>
            Doors open at 19:30 <ZoneNote timeZone="Pacific/Auckland" />
          </p>
          <StepperSample />
          <FieldSamples />
          <OrderSummary
            lines={[
              { ticketType: "Standing", quantity: 2, price: "€55.00" },
              { ticketType: "Balcony seat", quantity: 1, price: "€42.50" },
            ]}
            total="€97.50"
          />
          <p>
            Held until <LocalTime moment="2027-07-10T18:14:00Z" />
          </p>
          <p>
            Received <LocalTime moment="2027-07-10T18:14:00Z" hasDay />
          </p>
          <EmailFrame
            subject="Your tickets for The Late Trams"
            html="<p>Enjoy <b>the concert</b>.</p>"
            text="Enjoy the concert."
          />
          <NeedsScript otherwise={<p>Turn on JavaScript to see this.</p>}>
            <p>This needs JavaScript.</p>
          </NeedsScript>
          <RowList
            rows={[
              {
                id: "link",
                label: <TextLink href="/inbox">A link</TextLink>,
                value: "With text",
              },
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
