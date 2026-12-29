// The venues are real; everything that happens in them here is made up (RFC-001, section 4).
// Each has the source of its address and largest capacity, looked up on 2026-12-29.

const amsterdam = { addressCountry: "NL", timeZone: "Europe/Amsterdam" };
const london = { addressCountry: "GB", timeZone: "Europe/London" };
const newYork = { addressCountry: "US", timeZone: "America/New_York" };

export const venues = {
  // https://en.wikipedia.org/wiki/Johan_Cruyff_Arena
  arenaStadium: {
    ...amsterdam,
    name: "Johan Cruijff ArenA",
    streetAddress: "Johan Cruijff Boulevard 1",
    addressLocality: "Amsterdam",
    maximumAttendeeCapacity: 71_000,
  },
  // https://en.wikipedia.org/wiki/Ziggo_Dome
  ziggoDome: {
    ...amsterdam,
    name: "Ziggo Dome",
    streetAddress: "De Passage 100",
    addressLocality: "Amsterdam",
    maximumAttendeeCapacity: 17_000,
  },
  // https://en.wikipedia.org/wiki/AFAS_Live
  afasLive: {
    ...amsterdam,
    name: "AFAS Live",
    streetAddress: "ArenA Boulevard 590",
    addressLocality: "Amsterdam",
    maximumAttendeeCapacity: 6000,
  },
  // https://en.wikipedia.org/wiki/Paradiso_(Amsterdam)
  paradiso: {
    ...amsterdam,
    name: "Paradiso",
    streetAddress: "Weteringschans 6-8",
    addressLocality: "Amsterdam",
    maximumAttendeeCapacity: 1500,
  },
  // https://en.wikipedia.org/wiki/Wembley_Stadium
  wembley: {
    ...london,
    name: "Wembley Stadium",
    streetAddress: "South Way",
    addressLocality: "London",
    maximumAttendeeCapacity: 90_000,
  },
  // https://en.wikipedia.org/wiki/The_O2_Arena
  o2: {
    ...london,
    name: "The O2 Arena",
    streetAddress: "Peninsula Square",
    addressLocality: "London",
    maximumAttendeeCapacity: 20_000,
  },
  // https://en.wikipedia.org/wiki/Madison_Square_Garden
  madisonSquareGarden: {
    ...newYork,
    name: "Madison Square Garden",
    streetAddress: "4 Pennsylvania Plaza",
    addressLocality: "New York",
    maximumAttendeeCapacity: 20_000,
  },
  // https://en.wikipedia.org/wiki/Bowery_Ballroom
  boweryBallroom: {
    ...newYork,
    name: "Bowery Ballroom",
    streetAddress: "6 Delancey Street",
    addressLocality: "New York",
    maximumAttendeeCapacity: 575,
  },
};

export type VenueKey = keyof typeof venues;
