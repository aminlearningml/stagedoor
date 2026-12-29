import type { Db } from "../database.ts";
import {
  addMusicEvents,
  addMusicGroups,
  addOffers,
  addPerformers,
  addPlaces,
} from "../modules/catalog/index.ts";
import {
  addOrganizations,
  hasOrganizations,
} from "../modules/identity/index.ts";
import { addStock, addStockPools } from "../modules/inventory/index.ts";
import { demoConcerts, organizers } from "./concerts.ts";
import { venues, type VenueKey } from "./venues.ts";

/** Fills empty tables. Returns how many concerts it added: none if there was data already. */
export async function loadDemoData(db: Db, now: Date): Promise<number> {
  if (await hasOrganizations(db)) return 0;
  const concerts = demoConcerts(now);

  const organizerIds = new Map<string, string>();
  for (const name of Object.values(organizers)) {
    const [id] = await addOrganizations(db, [{ name }]);
    organizerIds.set(name, id as string);
  }
  const placeIds = new Map<VenueKey, string>();
  for (const key of Object.keys(venues) as VenueKey[]) {
    const [id] = await addPlaces(db, [venues[key]]);
    placeIds.set(key, id as string);
  }
  const groupIds = new Map<string, string>();
  for (const name of new Set(concerts.flatMap((one) => one.performers))) {
    const [id] = await addMusicGroups(db, [{ name }]);
    groupIds.set(name, id as string);
  }

  for (const { venue, performers, offers, pools, ...event } of concerts) {
    const organizer = {
      "Europe/Amsterdam": organizers.amsterdam,
      "Europe/London": organizers.london,
      "America/New_York": organizers.newYork,
    }[venues[venue].timeZone] as string;
    const [musicEventId] = (await addMusicEvents(db, [
      {
        ...event,
        organizerId: organizerIds.get(organizer) as string,
        placeId: placeIds.get(venue) as string,
      },
    ])) as [string];
    await addPerformers(
      db,
      performers.map((name, position) => ({
        musicEventId,
        musicGroupId: groupIds.get(name) as string,
        position,
      })),
    );

    const poolIds = new Map<string, string>();
    for (const [name, pool] of Object.entries(pools)) {
      const [id] = await addStockPools(db, [{ musicEventId, name, ...pool }]);
      poolIds.set(name, id as string);
    }
    const currency = { NL: "EUR", GB: "GBP", US: "USD" }[
      venues[venue].addressCountry
    ] as string;
    const offerIds = await addOffers(
      db,
      offers.map(({ pool: _pool, capacity: _capacity, ...offer }) => ({
        ...offer,
        musicEventId,
        priceCurrency: currency,
      })),
    );
    await addStock(
      db,
      offers.map((offer, index) => ({
        offerId: offerIds[index] as string,
        musicEventId,
        stockPoolId: poolIds.get(offer.pool) as string,
        capacity: offer.capacity,
        available: Math.min(offer.capacity, pools[offer.pool]?.available ?? 0),
      })),
    );
  }
  return concerts.length;
}
