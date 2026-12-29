import { redirect } from "next/navigation";
import { Message } from "../../../../components/message.tsx";
import { NeedsScript } from "../../../../components/needs-script.tsx";
import { findChoices } from "../../../../lib/organizer.ts";
import { words } from "../../../../lib/words.ts";
import { ConcertForm } from "../../concert-form.tsx";
import { concertsPath, Frame } from "../../frame.tsx";
import { findWork, may } from "../../work.ts";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.form.newTitle,
});

export default async function NewConcertPage({
  searchParams,
}: {
  searchParams: Promise<{ organizer?: string }>;
}) {
  const work = await findWork(
    "/dashboard/concerts/new",
    (await searchParams).organizer,
  );
  // Such as support, who looks at an organiser and can change nothing there.
  if (!may(work.role, "MusicEvent.edit"))
    redirect(concertsPath(work.role.organizer.id));
  const t = await words();
  const f = t.organizer.form;
  const id = work.role.organizer.id;
  return (
    <Frame t={t} work={work} title={f.newTitle}>
      {work.account.isShared && <p>{f.shared}</p>}
      <NeedsScript
        otherwise={
          <Message>
            <p>{t.common.needsScript}</p>
          </Message>
        }
      >
        <ConcertForm
          choices={await findChoices()}
          organizerId={id}
          canNameIt={!work.account.isShared}
          back={concertsPath(id)}
          draft={{
            name: "",
            performerIds: [""],
            placeId: "",
            seatMapId: "",
            date: "",
            doors: "19:00",
            start: "20:00",
            end: "",
            capacity: "",
            offers: [
              {
                name: "",
                price: "",
                capacity: "",
                seatMapAreaId: "",
                from: "",
                through: "",
              },
            ],
          }}
        />
      </NeedsScript>
    </Frame>
  );
}
