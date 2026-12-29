// The seat maps of two venues. The layouts are made up: they are not the real halls.
import type { VenueKey } from "./venues.ts";

interface Area {
  name: string;
  /** Without rows it is a standing area. */
  rows?: number;
  seatsPerRow?: number;
  standing?: number;
}

const block = (name: string): Area => ({ name, rows: 25, seatsPerRow: 40 });

const described: Partial<Record<VenueKey, { name: string; areas: Area[] }>> = {
  paradiso: {
    name: "Hall with balcony",
    areas: [
      { name: "Floor", standing: 1200 },
      { name: "Balcony", rows: 6, seatsPerRow: 20 },
    ],
  },
  ziggoDome: {
    name: "Floor and blocks",
    areas: [
      { name: "Floor", standing: 5000 },
      block("Block 101"),
      block("Block 102"),
      block("Block 103"),
    ],
  },
};

export type SeatedVenue = "paradiso" | "ziggoDome";

export function demoSeatMap(venue: SeatedVenue) {
  const { name: mapName, areas } = described[venue]!;
  return {
    name: mapName,
    areas: areas.map(({ name, rows = 0, seatsPerRow = 0, standing }) => ({
      name,
      kind: standing ? ("standing" as const) : ("seated" as const),
      capacity: standing ?? rows * seatsPerRow,
      seats: Array.from({ length: rows * seatsPerRow }, (_, index) => {
        const row = Math.floor(index / seatsPerRow);
        const column = index % seatsPerRow;
        return {
          rowName: String.fromCharCode("A".charCodeAt(0) + row),
          seatNumber: column + 1,
          x: column,
          y: row,
          // The two ends of the first row, next to the door.
          isAccessible:
            row === 0 && (column === 0 || column === seatsPerRow - 1),
        };
      }),
    })),
  };
}
