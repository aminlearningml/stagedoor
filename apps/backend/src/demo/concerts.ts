// The made-up concerts. Artists and organisers don't exist (RFC-001, section 4).
import { dayAt, momentAt, nextClockChange } from "../time.ts";
import { demoSeatMap, type SeatedVenue } from "./seat-maps.ts";
import { venues, type VenueKey } from "./venues.ts";

export const organizers = {
  amsterdam: "Lantaarn Live",
  london: "Copper Kettle Presents",
  newYork: "Hollow Pine Entertainment",
};

export interface DemoOffer {
  name: string;
  priceInCents: number;
  /** Offers with the same pool share its places. */
  pool: string;
  capacity: number;
  validFrom: Date;
  validThrough: Date | null;
  offerStatus: "active" | "paused" | "withdrawn";
}

export interface DemoConcert {
  name: string;
  performers: string[];
  venue: VenueKey;
  doorTime: Date;
  startDate: Date;
  endDate: Date | null;
  datePublished: Date | null;
  eventStatus: "scheduled" | "postponed" | "rescheduled" | "cancelled";
  offers: DemoOffer[];
  pools: Record<string, { capacity: number; available: number }>;
  /** With numbered seats: then each pool is the area of that name in its seat map. */
  seats?: SeatedVenue;
}

/** What is special about a concert. Everything left out is ordinary. */
interface Plan {
  performers: string[];
  venue: VenueKey;
  /** Days from the day of loading, or a day on the venue's calendar. */
  day: number | string;
  name?: string;
  start?: string;
  /** null: nobody knows when it ends. */
  end?: string | null;
  eventStatus?: DemoConcert["eventStatus"];
  unpublished?: boolean;
  /** Places left in a pool. Ordinarily most are left. */
  left?: Record<string, number>;
  tickets?: "family" | "earlyBird" | "notYetOnSale" | "paused";
  /** With numbered seats, at a venue with a seat map. */
  seats?: SeatedVenue;
}

type Ticket = [name: string, cents: number, pool: string, share: number];

// The share is the part of the venue that the pool holds. Prices are in the venue's currency.
const tickets: Record<VenueKey, Ticket[]> = {
  arenaStadium: [
    ["Pitch standing", 8900, "Pitch", 0.3],
    ["Stands", 6900, "Stands", 0.6],
  ],
  wembley: [
    ["Pitch standing", 9500, "Pitch", 0.3],
    ["Stands", 7500, "Stands", 0.6],
  ],
  ziggoDome: [
    ["Floor standing", 5900, "Floor", 0.4],
    ["Seated", 7400, "Seats", 0.5],
  ],
  o2: [
    ["Floor standing", 6500, "Floor", 0.3],
    ["Seated", 7900, "Seats", 0.6],
  ],
  madisonSquareGarden: [
    ["Floor", 12_900, "Floor", 0.2],
    ["Arena seating", 8900, "Seats", 0.7],
  ],
  afasLive: [
    ["Standing", 4500, "Standing", 0.7],
    ["Balcony seat", 5500, "Balcony", 0.2],
  ],
  paradiso: [["Standing", 2750, "Standing", 0.9]],
  boweryBallroom: [["General admission", 3000, "Standing", 0.9]],
};

const specialPlans = (now: Date): Plan[] => [
  // One artist, two nights in a row.
  { performers: ["Marlowe Vance"], venue: "ziggoDome", day: 24 },
  { performers: ["Marlowe Vance"], venue: "ziggoDome", day: 25 },
  // Two support acts.
  {
    performers: ["The Paper Lanterns", "Ivy Calder", "Night Ferry"],
    venue: "afasLive",
    day: 18,
  },
  {
    performers: ["Néon Sauvage"],
    venue: "paradiso",
    day: 9,
    left: { Standing: 0 },
  },
  {
    performers: ["Saltmarsh Radio"],
    venue: "boweryBallroom",
    day: 12,
    left: { Standing: 4 },
  },
  // Only one ticket type is sold out.
  {
    performers: ["Kestrel Avenue"],
    venue: "o2",
    day: 33,
    left: { Floor: 0 },
  },
  {
    performers: ["Juniper & the Tides"],
    venue: "afasLive",
    day: 46,
    tickets: "earlyBird",
  },
  {
    performers: ["Atlas Monroe"],
    venue: "wembley",
    day: 210,
    tickets: "notYetOnSale",
  },
  // Adult and child tickets share places.
  {
    performers: ["The Buttonwood Band"],
    venue: "afasLive",
    day: 52,
    start: "15:00",
    end: "17:00",
    tickets: "family",
  },
  {
    performers: ["Delphine Roux"],
    venue: "paradiso",
    day: 27,
    tickets: "paused",
  },
  {
    performers: ["Gravel Choir"],
    venue: "madisonSquareGarden",
    day: 40,
    eventStatus: "cancelled",
  },
  {
    performers: ["Sunder Lane"],
    venue: "ziggoDome",
    day: 61,
    eventStatus: "postponed",
  },
  {
    performers: ["Océane Marais"],
    venue: "paradiso",
    day: 74,
    eventStatus: "rescheduled",
  },
  // Ends after midnight.
  {
    performers: ["Vantablack Disco"],
    venue: "boweryBallroom",
    day: 30,
    start: "22:30",
    end: "00:45",
  },
  // Nobody knows when it ends.
  {
    performers: ["Old Harbour Ensemble"],
    venue: "paradiso",
    day: 15,
    end: null,
  },
  {
    performers: ["Fjällräv Söderström"],
    venue: "ziggoDome",
    day: dayAt(
      "Europe/Amsterdam",
      momentAt(
        "Europe/Amsterdam",
        nextClockChange("Europe/Amsterdam", now),
        "12:00",
      ),
      3,
    ),
  },
  {
    name: "The Extraordinary Travelling Orchestra of Lost and Found Songs: An Evening of Music for Everyone Who Ever Missed the Last Train Home",
    performers: ["Lost and Found Orchestra"],
    venue: "afasLive",
    day: 88,
  },
  // Two concerts that start at the same moment.
  { performers: ["Björk-Anders Lykke"], venue: "paradiso", day: 36 },
  { performers: ["Mateo Peñaranda"], venue: "afasLive", day: 36 },
  {
    performers: ["Secret Season"],
    venue: "ziggoDome",
    day: 120,
    unpublished: true,
  },
  // Over already, so only its organiser sees it.
  { performers: ["Copper Harbour"], venue: "paradiso", day: -6 },
  // Numbered seats. Far away, so that the first concerts in the list need no seats.
  {
    performers: ["The Velvet Ushers"],
    venue: "paradiso",
    day: 95,
    seats: "paradiso",
  },
  {
    performers: ["Northern Atrium"],
    venue: "ziggoDome",
    day: 130,
    seats: "ziggoDome",
  },
  // A stadium in each city that has one.
  { performers: ["Atlas Monroe"], venue: "arenaStadium", day: 203 },
];

// Ordinary concerts, to fill the year.
const others = [
  "Amber Hollow",
  "Bastien Kruger",
  "Cobalt Gardens",
  "Dune Sisters",
  "Ember Street Social",
  "Foxglove Parade",
  "Hallie Brink",
  "Iron Meadow",
  "Jonah Ashgrove",
  "Lumen Coast",
  "Mira Solano",
  "North Quay",
  "Orchid Static",
  "Quiet Engines",
  "Rosa Velasquez Trio",
  "Silver Thicket",
  "Tamsin Reed",
  "Umbra Falls",
  "Wren Holloway",
  "Zoë Marchetti",
];
// Stadiums come up now and then, clubs and halls often.
const rooms: VenueKey[] = [
  "paradiso",
  "afasLive",
  "boweryBallroom",
  "ziggoDome",
  "o2",
  "paradiso",
  "madisonSquareGarden",
  "wembley",
  "boweryBallroom",
  "afasLive",
  "arenaStadium",
  "o2",
  "ziggoDome",
];
const howMany = 61;

const seatedTickets: Record<
  SeatedVenue,
  [name: string, cents: number, area: string][]
> = {
  paradiso: [
    ["Standing", 3200, "Floor"],
    ["Balcony", 4500, "Balcony"],
  ],
  ziggoDome: [
    ["Standing", 5500, "Floor"],
    ["VIP", 11_000, "Block 101"],
    ["Balcony", 7500, "Block 102"],
    ["Student", 4000, "Block 103"],
  ],
};

export function demoConcerts(now: Date): DemoConcert[] {
  const special = specialPlans(now);
  const ordinary = Array.from(
    { length: howMany - special.length },
    (_, index): Plan => ({
      performers: [others[index % others.length] as string],
      venue: rooms[index % rooms.length] as VenueKey,
      // Spread over the year, the first within a week.
      day: 5 + index * 9,
    }),
  );
  return [...special, ...ordinary].map((plan) => concert(plan, now));
}

function concert(plan: Plan, now: Date): DemoConcert {
  const { timeZone, maximumAttendeeCapacity } = venues[plan.venue];
  const day =
    typeof plan.day === "string" ? plan.day : dayAt(timeZone, now, plan.day);
  const at = (time: string, on = day) => momentAt(timeZone, on, time);
  const daysFromNow = (days: number) =>
    new Date(now.getTime() + days * 86_400_000);

  const start = plan.start ?? "20:30";
  const end = plan.end === undefined ? "23:00" : plan.end;
  const startDate = at(start);
  // An end that reads earlier than the start is on the next day.
  const endDay =
    end && end < start ? dayAt(timeZone, at("12:00"), 1) : undefined;

  const offers: DemoOffer[] = [];
  const pools: DemoConcert["pools"] = {};
  for (const [name, priceInCents, pool, share] of plan.seats
    ? []
    : tickets[plan.venue]) {
    const capacity = Math.floor(maximumAttendeeCapacity * share);
    pools[pool] = {
      capacity,
      available:
        plan.left?.[pool] ??
        // Nobody can buy a ticket for a draft.
        (plan.unpublished ? capacity : Math.floor(capacity * 0.6)),
    };
    offers.push({
      name,
      priceInCents,
      pool,
      capacity,
      validFrom: daysFromNow(plan.tickets === "notYetOnSale" ? 30 : -30),
      validThrough: null,
      offerStatus: "active",
    });
  }

  if (plan.seats)
    for (const [name, priceInCents, areaName] of seatedTickets[plan.seats]) {
      const area = demoSeatMap(plan.seats).areas.find(
        (one) => one.name === areaName,
      )!;
      // No seat is taken: a sold seat would need an order.
      pools[areaName] = {
        capacity: area.capacity,
        available:
          area.kind === "seated"
            ? area.capacity
            : Math.floor(area.capacity * 0.6),
      };
      offers.push({
        name,
        priceInCents,
        pool: areaName,
        capacity: area.capacity,
        validFrom: daysFromNow(-30),
        validThrough: null,
        offerStatus: "active",
      });
    }

  const [main] = offers as [DemoOffer, ...DemoOffer[]];
  if (plan.tickets === "earlyBird")
    offers.push({
      ...main,
      name: "Early bird standing",
      priceInCents: main.priceInCents - 1000,
      validThrough: daysFromNow(-7),
    });
  if (plan.tickets === "paused") main.offerStatus = "paused";
  if (plan.tickets === "family") {
    main.name = "Adult";
    offers.push({ ...main, name: "Child", priceInCents: 1500 });
  }

  return {
    name: plan.name ?? (plan.performers[0] as string),
    performers: plan.performers,
    venue: plan.venue,
    // Doors open an hour before the start.
    doorTime: new Date(startDate.getTime() - 3_600_000),
    startDate,
    endDate: end ? at(end, endDay) : null,
    datePublished: plan.unpublished ? null : daysFromNow(-30),
    eventStatus: plan.eventStatus ?? "scheduled",
    offers,
    pools,
    ...(plan.seats && { seats: plan.seats }),
  };
}
