import { Button, ButtonLink } from "../../components/button.tsx";
import { Column, Columns } from "../../components/columns.tsx";
import { ItemCard, ItemCards } from "../../components/item-card.tsx";
import { LinkRow } from "../../components/link-row.tsx";
import { SearchHero } from "../../components/search-hero.tsx";
import { TicketTypeRow, TicketTypes } from "../../components/ticket-type.tsx";
import { ConcertCard, ConcertCards } from "../../components/concert-card.tsx";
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
import { SeatSample } from "./seat-sample.tsx";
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
            <Button isDisabled>Disabled</Button> <Button isPending>Busy</Button>{" "}
            <ButtonLink variant="secondary" href="/">
              A link
            </ButtonLink>
          </p>
          <Button isWide>Wide</Button>
          <SearchHero title="Find a concert">
            <p>The search goes here.</p>
          </SearchHero>
          <ConcertCards>
            <ConcertCard
              href="/"
              seed="0199b3f0-0000-7000-8000-000000000002"
              name="Néon Sauvage"
              lines={["Saturday 10 July 2027", "Paradiso, Amsterdam"]}
              label={<Status tone="bad">Sold out</Status>}
              price="From €27.50"
            />
          </ConcertCards>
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
          <Columns>
            <Column>
              <TicketTypes>
                <TicketTypeRow
                  name="Standing"
                  price="€30.84"
                  oldPrice="€34.27"
                  label={<Status tone="warning">Few left</Status>}
                >
                  <StepperSample />
                </TicketTypeRow>
                <TicketTypeRow
                  name="Balcony"
                  price="€47.79"
                  detail="with €2.79 fee"
                  seats="Row B, seats 11 and 12"
                >
                  <Button variant="secondary">Change seats</Button>
                </TicketTypeRow>
              </TicketTypes>
            </Column>
            <Column>
              <ItemCards label="Tickets">
                <ItemCard name="Balcony" detail="Row B, seat 12">
                  <TextLink href="/orders">Return</TextLink>
                </ItemCard>
                <ItemCard name="Balcony" detail="Row B, seat 11">
                  <Status tone="warning">Asked back</Status>
                </ItemCard>
              </ItemCards>
              <LinkRow>
                <TextLink href="/">One link</TextLink>
                <TextLink href="/">Another link</TextLink>
              </LinkRow>
            </Column>
          </Columns>
          <SeatSample />
          <FieldSamples />
          <OrderSummary
            lines={[
              { label: "2 × Standing", price: "€55.00" },
              {
                label: "1 × Balcony",
                detail: "Row B, seat 12",
                price: "€42.50",
              },
            ]}
            totalLabel="Total"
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
