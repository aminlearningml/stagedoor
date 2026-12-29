// What we check before we save or publish a concert (RFC-004, section 7).
import { wrongField } from "../../errors.ts";
import type { MusicEventInput } from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";

/** An organiser chooses from these: with free text, a visitor could put anything on our site. */
export const offerNames = [
  "Standing",
  "Early bird",
  "Late entry",
  "Child",
  "Student",
  "Balcony",
  "VIP",
];

const mostPerformers = 5;
const mostOffers = 5;
const mostOffersWithMap = 10;
const mostPlaces = 100_000;
const lowestPrice = 100;
const highestPrice = 100_000;
const yearsAhead = 2;
const hour = 3_600_000;

/** Throws for the first mistake, in the order of the input. */
export function checkMusicEvent(
  input: MusicEventInput,
  known: {
    now: Date;
    /** For each of performerIds, whether this artist exists. */
    performersExist: boolean[];
    /** Undefined when there is no such venue. */
    place: { maximumAttendeeCapacity: number } | undefined;
    /** The chosen map of that venue. Undefined when none is chosen, or it isn't one. */
    seatMap?: { area: { id: string; capacity: number }[] } | undefined;
  },
): void {
  const { performerIds, startDate, capacity, offers } = input;

  if (performerIds.length < 1 || performerIds.length > mostPerformers)
    throw wrongField("performerIds", `Choose 1 to ${mostPerformers} artists`);
  for (const [index, id] of performerIds.entries()) {
    const field = `performerIds.${index}`;
    if (!known.performersExist[index])
      throw wrongField(field, "We can't find this artist");
    if (performerIds.indexOf(id) < index)
      throw wrongField(field, "Choose each artist once");
  }

  if (!known.place) throw wrongField("placeId", "We can't find this venue");
  const { seatMap } = known;
  if (input.seatMapId != null && !seatMap)
    throw wrongField("seatMapId", "This venue has no such seat map");

  checkTimes(input, known.now);

  const most = Math.min(known.place.maximumAttendeeCapacity, mostPlaces);
  if (seatMap) {
    if (capacity != null)
      throw wrongField(
        "capacity",
        "With a seat map, its areas decide the places: leave this out",
      );
  } else if (capacity == null || capacity < 1 || capacity > most)
    throw wrongField("capacity", `This venue has 1 to ${most} places`);

  const mostTypes = seatMap ? mostOffersWithMap : mostOffers;
  if (offers.length > mostTypes)
    throw wrongField("offers", `Use at most ${mostTypes} ticket types`);
  for (const [index, offer] of offers.entries()) {
    const wrong = (field: keyof typeof offer, message: string) =>
      wrongField(`offers.${index}.${field}`, message);
    if (!offerNames.includes(offer.name))
      throw wrong("name", "Choose a name from the list");
    const area = seatMap?.area.find(
      (one) => one.id === readId("SeatMapArea", offer.seatMapAreaId ?? ""),
    );
    if (seatMap && !area)
      throw wrong("seatMapAreaId", "Choose an area of the seat map");
    if (!seatMap && offer.seatMapAreaId != null)
      throw wrong("seatMapAreaId", "This concert has no seat map");
    const sameName = offers.findIndex(
      (one) =>
        one.name === offer.name && one.seatMapAreaId === offer.seatMapAreaId,
    );
    if (sameName < index)
      throw wrong(
        "name",
        seatMap ? "Use each name once in an area" : "Use each name once",
      );
    if (offer.priceInCents < lowestPrice || offer.priceInCents > highestPrice)
      throw wrong(
        "priceInCents",
        `A price is from ${lowestPrice} to ${highestPrice} cents`,
      );
    if (offer.capacity < 1 || offer.capacity > (area?.capacity ?? capacity!))
      throw wrong(
        "capacity",
        `A ticket type has at least 1 ticket, and at most the places of ${seatMap ? "its area" : "the concert"}`,
      );
    if (offer.validFrom >= startDate)
      throw wrong("validFrom", "The sale must start before the concert");
    if (offer.validThrough) {
      if (offer.validThrough <= offer.validFrom)
        throw wrong("validThrough", "The sale must end after it starts");
      if (offer.validThrough > startDate)
        throw wrong(
          "validThrough",
          "The sale can't end after the start of the concert",
        );
    }
  }
}

/** Whether someone can still buy a ticket, now or later. Time has passed since the draft was saved. */
export const isReady = (
  musicEvent: { startDate: Date },
  offers: { validThrough: Date | null }[],
  now: Date,
): boolean =>
  musicEvent.startDate > now &&
  offers.some((offer) => !offer.validThrough || offer.validThrough > now);

function inYears(from: Date, years: number): Date {
  const moment = new Date(from);
  moment.setUTCFullYear(moment.getUTCFullYear() + years);
  return moment;
}

/** The rules for the doors, the start and the end, also for a concert that moves. */
export function checkTimes(
  input: {
    doorTime?: Date | null | undefined;
    startDate: Date;
    endDate?: Date | null | undefined;
  },
  now: Date,
): void {
  const { doorTime, startDate, endDate } = input;
  const start = startDate.getTime();
  if (doorTime) {
    if (doorTime > startDate)
      throw wrongField("doorTime", "The doors can't open after the start");
    if (start - doorTime.getTime() > 12 * hour)
      throw wrongField(
        "doorTime",
        "The doors can open at most 12 hours before the start",
      );
  }
  if (startDate <= now)
    throw wrongField("startDate", "The start must be in the future");
  if (startDate > inYears(now, yearsAhead))
    throw wrongField(
      "startDate",
      `The start can be at most ${yearsAhead} years away`,
    );
  if (endDate) {
    if (endDate <= startDate)
      throw wrongField("endDate", "The end must be after the start");
    if (endDate.getTime() - start > 24 * hour)
      throw wrongField(
        "endDate",
        "The end can be at most 24 hours after the start",
      );
  }
}
