"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../../../components/button.tsx";
import { Form } from "../../../../../components/form.tsx";
import { Message } from "../../../../../components/message.tsx";
import { Select } from "../../../../../components/select.tsx";
import { TextField } from "../../../../../components/text-field.tsx";
import { useWords } from "../../../../../components/visitor.tsx";
import type { ConcertChoices } from "../../../../../lib/organizer.ts";
import { sendChange } from "../../../../../lib/send-change.ts";
import { useChange } from "../../../../use-change.ts";
import { fieldKey, Refusal } from "../../../change-button.tsx";

interface When {
  placeId: string;
  date: string;
  doors: string;
  start: string;
  end: string;
}

/** Gives the concert another date, venue or times. */
export function MoveForm({
  musicEventId,
  version,
  places,
  hasSeats,
  was,
}: {
  musicEventId: string;
  version: number;
  places: ConcertChoices["places"];
  hasSeats: boolean;
  was: When;
}) {
  const { organizer } = useWords();
  const t = organizer.form;
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [when, setWhen] = useState(was);
  const set = (part: Partial<When>) => setWhen((now) => ({ ...now, ...part }));
  const errorAt = (field: string) =>
    answer.field === field ? organizer.fields[fieldKey(field)] : undefined;
  const place = places.find((one) => one.id === when.placeId);

  const move = () =>
    change(async () => {
      const result = await sendChange("/api/organizer/move", {
        musicEventId,
        version,
        ...when,
      });
      if (!result.code) {
        router.push(`/dashboard/concerts/${musicEventId}`);
        router.refresh();
      }
      return result;
    });

  return (
    <Form label={organizer.change.move} onSubmit={move}>
      {hasSeats ? (
        <p>{organizer.change.seatsStay(place?.name ?? "")}</p>
      ) : (
        <Select
          label={t.venue}
          options={places.map((one) => ({
            value: one.id,
            label: t.venueIn(one.name, one.addressLocality),
          }))}
          value={when.placeId}
          onChange={(placeId) => set({ placeId })}
          error={errorAt("placeId")}
        />
      )}
      {place && <p>{t.clock(place.addressLocality)}</p>}
      <TextField
        label={t.date}
        type="date"
        value={when.date}
        onChange={(date) => set({ date })}
        error={errorAt("startDate")}
      />
      <TextField
        label={t.doors}
        type="time"
        value={when.doors}
        onChange={(doors) => set({ doors })}
        error={errorAt("doorTime")}
      />
      <TextField
        label={t.start}
        type="time"
        value={when.start}
        onChange={(start) => set({ start })}
      />
      <TextField
        label={t.end}
        type="time"
        value={when.end}
        onChange={(end) => set({ end })}
        error={errorAt("endDate")}
      />
      <Message>
        <p>{organizer.change.moveNote}</p>
      </Message>
      <Button type="submit" isPending={isPending}>
        {organizer.change.moveButton}
      </Button>
      <Refusal answer={answer} />
    </Form>
  );
}
