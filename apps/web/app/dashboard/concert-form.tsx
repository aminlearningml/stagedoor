"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "../../components/button.tsx";
import { Column, Columns } from "../../components/columns.tsx";
import { Form } from "../../components/form.tsx";
import { LinkRow } from "../../components/link-row.tsx";
import { Select } from "../../components/select.tsx";
import { TextField } from "../../components/text-field.tsx";
import { useWords } from "../../components/visitor.tsx";
import type { ConcertChoices } from "../../lib/organizer.ts";
import type { TypedConcert, TypedOffer } from "../../lib/organizer-changes.ts";
import { sendChange } from "../../lib/send-change.ts";
import { useChange } from "../use-change.ts";
import { fieldKey, Refusal } from "./change-button.tsx";

/** Makes a draft, or changes one. */
export function ConcertForm({
  choices,
  organizerId,
  draft,
  saved,
  canNameIt,
  back,
}: {
  choices: ConcertChoices;
  organizerId: string;
  draft: TypedConcert;
  /** The draft that this changes, with the version that the user sees. */
  saved?: { musicEventId: string; version: number };
  /** A demo organiser has no free text: everybody can use it. */
  canNameIt: boolean;
  back: string;
}) {
  const { organizer } = useWords();
  const t = organizer.form;
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [concert, setConcert] = useState(draft);
  const set = (part: Partial<TypedConcert>) =>
    setConcert((now) => ({ ...now, ...part }));
  const setOffer = (index: number, part: Partial<TypedOffer>) =>
    set({
      offers: concert.offers.map((offer, at) =>
        at === index ? { ...offer, ...part } : offer,
      ),
    });

  const place = choices.places.find((one) => one.id === concert.placeId);
  const map = place?.seatMap.find((one) => one.id === concert.seatMapId);
  const errorAt = (field: string) =>
    answer.field === field ? organizer.fields[fieldKey(field)] : undefined;
  const nothing = { value: "", label: t.choose };

  const save = () =>
    change(async () => {
      const result = await sendChange("/api/organizer/save", {
        ...saved,
        organizerId,
        concert,
      });
      if (result.musicEventId) {
        router.push(`/dashboard/concerts/${result.musicEventId}`);
        router.refresh();
      }
      return result;
    });

  const artists = [
    nothing,
    ...choices.musicGroups.map(({ id, name }) => ({ value: id, label: name })),
  ];

  return (
    <Form label={saved ? t.editTitle(draft.name) : t.newTitle} onSubmit={save}>
      <Columns>
        <Column isMain>
          <h2>{t.what}</h2>
          {concert.performerIds.map((id, index) => (
            <LinkRow key={index}>
              <Select
                label={index === 0 ? t.mainAct : t.act(index + 1)}
                options={artists}
                value={id}
                onChange={(value) =>
                  set({
                    performerIds: concert.performerIds.map((old, at) =>
                      at === index ? value : old,
                    ),
                  })
                }
                error={errorAt(`performerIds.${index}`)}
              />
              {index > 0 && (
                <Button
                  variant="secondary"
                  label={t.removeAct(index + 1)}
                  onPress={() =>
                    set({
                      performerIds: concert.performerIds.filter(
                        (_, at) => at !== index,
                      ),
                    })
                  }
                >
                  {t.removeActShort}
                </Button>
              )}
            </LinkRow>
          ))}
          {concert.performerIds.length < 5 && (
            <Button
              variant="secondary"
              onPress={() =>
                set({ performerIds: [...concert.performerIds, ""] })
              }
            >
              {t.addAct}
            </Button>
          )}
          {canNameIt && (
            <TextField
              label={t.name}
              hint={t.nameHint}
              value={concert.name}
              onChange={(name) => set({ name })}
              error={errorAt("name")}
            />
          )}
          <Select
            label={t.venue}
            options={[
              nothing,
              ...choices.places.map((one) => ({
                value: one.id,
                label: t.venueIn(one.name, one.addressLocality),
              })),
            ]}
            value={concert.placeId}
            onChange={(placeId) =>
              set({
                placeId,
                seatMapId: "",
                offers: concert.offers.map((offer) => ({
                  ...offer,
                  seatMapAreaId: "",
                })),
              })
            }
            error={errorAt("placeId")}
          />
          {place && place.seatMap.length > 0 && (
            <Select
              label={t.seats}
              options={[
                { value: "", label: t.noSeats },
                ...place.seatMap.map(({ id, name }) => ({
                  value: id,
                  label: name,
                })),
              ]}
              value={concert.seatMapId}
              onChange={(seatMapId) => set({ seatMapId })}
              error={errorAt("seatMapId")}
            />
          )}
        </Column>
        <Column isMain>
          <h2>{t.when}</h2>
          {place && <p>{t.clock(place.addressLocality)}</p>}
          <TextField
            label={t.date}
            type="date"
            value={concert.date}
            onChange={(date) => set({ date })}
            error={errorAt("startDate")}
          />
          <TextField
            label={t.doors}
            type="time"
            value={concert.doors}
            onChange={(doors) => set({ doors })}
            error={errorAt("doorTime")}
          />
          <TextField
            label={t.start}
            type="time"
            value={concert.start}
            onChange={(start) => set({ start })}
          />
          <TextField
            label={t.end}
            type="time"
            value={concert.end}
            onChange={(end) => set({ end })}
            error={errorAt("endDate")}
          />
          {!map && (
            <TextField
              label={t.capacity}
              inputMode="numeric"
              value={concert.capacity}
              onChange={(capacity) => set({ capacity })}
              {...(place && {
                hint: t.capacityHint(String(place.maximumAttendeeCapacity)),
              })}
              error={errorAt("capacity")}
            />
          )}
        </Column>
      </Columns>
      <h2>{t.types}</h2>
      {concert.offers.map((offer, index) => {
        const at = (field: string) => errorAt(`offers.${index}.${field}`);
        return (
          <Columns key={index}>
            <Column isMain>
              <Select
                label={t.type(index + 1)}
                options={[
                  nothing,
                  ...choices.offerNames.map((name) => ({
                    value: name,
                    label: name,
                  })),
                ]}
                value={offer.name}
                onChange={(name) => setOffer(index, { name })}
                error={at("name")}
              />
              {map && (
                <Select
                  label={t.area}
                  options={[
                    nothing,
                    ...map.area.map(({ id, name }) => ({
                      value: id,
                      label: name,
                    })),
                  ]}
                  value={offer.seatMapAreaId}
                  onChange={(seatMapAreaId) =>
                    setOffer(index, { seatMapAreaId })
                  }
                  error={at("seatMapAreaId")}
                />
              )}
              <TextField
                label={t.price(place?.priceCurrency ?? "EUR")}
                hint={t.priceHint}
                inputMode="decimal"
                value={offer.price}
                onChange={(price) => setOffer(index, { price })}
                error={at("priceInCents")}
              />
              <TextField
                label={t.typeCapacity}
                hint={t.typeCapacityHint}
                inputMode="numeric"
                value={offer.capacity}
                onChange={(capacity) => setOffer(index, { capacity })}
                error={at("capacity")}
              />
            </Column>
            <Column isMain>
              <TextField
                label={t.from}
                hint={t.fromHint}
                type="datetime-local"
                value={offer.from}
                onChange={(from) => setOffer(index, { from })}
                error={at("validFrom")}
              />
              <TextField
                label={t.through}
                hint={t.throughHint}
                type="datetime-local"
                value={offer.through}
                onChange={(through) => setOffer(index, { through })}
                error={at("validThrough")}
              />
              <Button
                variant="secondary"
                label={t.removeType(index + 1)}
                onPress={() =>
                  set({
                    offers: concert.offers.filter(
                      (_, other) => other !== index,
                    ),
                  })
                }
              >
                {t.removeTypeShort}
              </Button>
            </Column>
          </Columns>
        );
      })}
      {concert.offers.length < (map ? 10 : 5) && (
        <Button
          variant="secondary"
          onPress={() => set({ offers: [...concert.offers, emptyOffer] })}
        >
          {t.addType}
        </Button>
      )}
      <Refusal answer={answer} />
      <LinkRow>
        <Button type="submit" isPending={isPending}>
          {t.save}
        </Button>
        <ButtonLink href={back} variant="secondary">
          {t.cancel}
        </ButtonLink>
      </LinkRow>
    </Form>
  );
}

const emptyOffer: TypedOffer = {
  name: "",
  price: "",
  capacity: "",
  seatMapAreaId: "",
  from: "",
  through: "",
};
