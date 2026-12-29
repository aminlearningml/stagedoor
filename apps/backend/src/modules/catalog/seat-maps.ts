// The plans of the venues, and their seats (RFC-006, section 7). They never change.
import { asc, eq, inArray, type SQL } from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { Seat, SeatMap } from "../../generated/graphql.ts";
import { seat, seatMap, seatMapArea } from "./tables.ts";

type Found = SeatMap & { placeId: string };

async function findWhere(db: Db, where: SQL): Promise<Found[]> {
  const rows = await db
    .select()
    .from(seatMap)
    .innerJoin(seatMapArea, eq(seatMapArea.seatMapId, seatMap.id))
    .where(where)
    .orderBy(asc(seatMap.name), asc(seatMap.id), asc(seatMapArea.position));
  const maps = new Map<string, Found>();
  for (const { SeatMap: map, SeatMapArea: area } of rows) {
    const found = maps.get(map.id) ?? { ...map, area: [] };
    maps.set(map.id, found);
    found.area.push(area);
  }
  return [...maps.values()];
}

/**
 * The maps of these venues, to find by venue, by ID or by area. A concert's map is always one
 * of its venue.
 */
export async function findSeatMaps(db: Db, placeIds: string[]) {
  const maps =
    placeIds.length === 0
      ? []
      : await findWhere(db, inArray(seatMap.placeId, [...new Set(placeIds)]));
  const areas = maps.flatMap((one) => one.area);
  return {
    ofPlace: (placeId: string) => maps.filter((one) => one.placeId === placeId),
    map: (id: string | null) => maps.find((one) => one.id === id) ?? null,
    area: (id: string | null) => areas.find((one) => one.id === id) ?? null,
  };
}

const seatsWhere = (db: Db, where: SQL) =>
  db
    .select({
      id: seat.id,
      seatMapAreaId: seat.seatMapAreaId,
      areaName: seatMapArea.name,
      rowName: seat.rowName,
      seatNumber: seat.seatNumber,
      x: seat.x,
      y: seat.y,
      isAccessible: seat.isAccessible,
    })
    .from(seat)
    .innerJoin(seatMapArea, eq(seat.seatMapAreaId, seatMapArea.id))
    .where(where)
    .orderBy(asc(seat.y), asc(seat.seatNumber));

/** All seats of one area, by row and number. Null when there is no such area. */
export async function findSeatsOfArea(
  db: Db,
  seatMapAreaId: string,
): Promise<Seat[] | null> {
  const [area] = await db
    .select({ id: seatMapArea.id })
    .from(seatMapArea)
    .where(eq(seatMapArea.id, seatMapAreaId));
  return area ? seatsWhere(db, eq(seat.seatMapAreaId, seatMapAreaId)) : null;
}

export async function findSeats(db: Db, ids: string[]) {
  return ids.length === 0 ? [] : seatsWhere(db, inArray(seat.id, ids));
}

/** Adds one map with its areas and seats: for the demo data and tests. */
export async function addSeatMap(
  db: Db,
  map: { placeId: string; name: string },
  areas: {
    name: string;
    kind: "standing" | "seated";
    capacity: number;
    seats: Omit<typeof seat.$inferInsert, "seatMapAreaId">[];
  }[],
) {
  const [{ id }] = (await db
    .insert(seatMap)
    .values(map)
    .returning({ id: seatMap.id })) as [{ id: string }];
  const added = [];
  for (const [position, { seats, ...area }] of areas.entries()) {
    const [{ id: seatMapAreaId }] = (await db
      .insert(seatMapArea)
      .values({ ...area, seatMapId: id, position })
      .returning({ id: seatMapArea.id })) as [{ id: string }];
    if (seats.length > 0)
      await db
        .insert(seat)
        .values(seats.map((one) => ({ ...one, seatMapAreaId })));
    added.push({ ...area, id: seatMapAreaId });
  }
  return { id, areas: added };
}
