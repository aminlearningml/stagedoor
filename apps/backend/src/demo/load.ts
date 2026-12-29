import type { Db } from "../database.ts";
import {
  addMusicEventChanges,
  addMusicEvents,
  addMusicGroups,
  addOffers,
  addPerformers,
  addPlaces,
  addSeatMap,
  currencyOf,
} from "../modules/catalog/index.ts";
import { addEndedPromotion, saveTerms } from "../modules/billing/index.ts";
import {
  addOrganizations,
  addRegisteredUser,
  endPlatformRoles,
  findOrganizer,
  findPlatform,
  hasOrganizations,
  isRegistered,
  restoreDemoRole,
} from "../modules/identity/index.ts";
import { addStock, addStockPools } from "../modules/inventory/index.ts";
import { demoAccounts, platformAccounts, platformName } from "./accounts.ts";
import { loadExamples } from "./examples.ts";
import { demoSeatMap, type SeatedVenue } from "./seat-maps.ts";
import {
  demoConcerts,
  organizers,
  type DemoConcert,
  type DemoOffer,
} from "./concerts.ts";
import { venues, type VenueKey } from "./venues.ts";

/** Fills empty tables. Returns how many concerts it added: none if there was data already. */
export async function loadDemoData(db: Db, now: Date): Promise<number> {
  if (await hasOrganizations(db)) return 0;
  const concerts = demoConcerts(now);

  const organizerIds = new Map<string, string>();
  for (const name of Object.values(organizers)) {
    const [id] = await addOrganizations(db, [{ name, isListed: true }]);
    organizerIds.set(name, id as string);
  }
  const placeIds = new Map<VenueKey, string>();
  for (const key of Object.keys(venues) as VenueKey[]) {
    const [id] = await addPlaces(db, [venues[key]]);
    placeIds.set(key, id as string);
  }
  const seatMaps = new Map<VenueKey, Awaited<ReturnType<typeof addSeatMap>>>();
  for (const key of ["paradiso", "ziggoDome"] satisfies SeatedVenue[]) {
    const { name, areas } = demoSeatMap(key);
    const placeId = placeIds.get(key)!;
    seatMaps.set(key, await addSeatMap(db, { placeId, name }, areas));
  }
  const groupIds = new Map<string, string>();
  for (const name of new Set(concerts.flatMap((one) => one.performers))) {
    const [id] = await addMusicGroups(db, [{ name }]);
    groupIds.set(name, id as string);
  }

  for (const {
    venue,
    performers,
    offers,
    pools,
    seats,
    ...event
  } of concerts) {
    const seatMap = seats && seatMaps.get(seats)!;
    const areaId = (name: string) =>
      seatMap?.areas.find((one) => one.name === name)!.id ?? null;
    const organizer = {
      "Europe/Amsterdam": organizers.amsterdam,
      "Europe/London": organizers.london,
      "America/New_York": organizers.newYork,
    }[venues[venue].timeZone] as string;
    const [musicEventId] = (await addMusicEvents(db, [
      {
        ...event,
        seatMapId: seatMap?.id ?? null,
        organizerId: organizerIds.get(organizer) as string,
        isListed: true,
        placeId: placeIds.get(venue) as string,
      },
    ])) as [string];
    if (event.eventStatus !== "scheduled") {
      const isMoved = event.eventStatus === "rescheduled";
      // Nobody has to hear it. The old date of an example is made up.
      await addMusicEventChanges(db, [
        {
          musicEventId,
          version: 1,
          kind: event.eventStatus,
          previousStartDate: isMoved
            ? new Date(event.startDate.getTime() - 86_400_000)
            : null,
          newStartDate: isMoved ? event.startDate : null,
          dateHandled: now,
        },
      ]);
    }
    if (event.datePublished)
      await saveTerms(db, {
        musicEventId,
        organizerId: organizerIds.get(organizer) as string,
        priceCurrency: currencyOf(venues[venue].addressCountry),
      });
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
      const [id] = await addStockPools(db, [
        { musicEventId, name, seatMapAreaId: areaId(name), ...pool },
      ]);
      poolIds.set(name, id as string);
    }
    const currency = currencyOf(venues[venue].addressCountry);
    const offerIds = await addOffers(
      db,
      offers.map(({ pool, capacity: _capacity, ...offer }) => ({
        ...offer,
        musicEventId,
        priceCurrency: currency,
        seatMapAreaId: areaId(pool),
      })),
    );
    await addStock(
      db,
      offers.map((offer, index) => ({
        offerId: offerIds[index] as string,
        musicEventId,
        stockPoolId: poolIds.get(offer.pool) as string,
        capacity: offer.capacity,
        available: offer.capacity - soldOf(offer, offers, pools),
      })),
    );
  }
  await addEndedPromotion(db, now);
  await loadExamples(db, now, { placeIds, groupIds });
  return concerts.length;
}

/** What is sold of this type: the types that share places divide what is sold of those. */
function soldOf(
  offer: DemoOffer,
  offers: DemoOffer[],
  pools: DemoConcert["pools"],
): number {
  const pool = pools[offer.pool];
  if (!pool) throw new Error(`There is no pool ${offer.pool}`);
  const sold = pool.capacity - pool.available;
  const sharing = offers.filter((one) => one.pool === offer.pool);
  const each = Math.floor(sold / sharing.length);
  // The first also gets what is left after dividing.
  return offer === sharing[0] ? sold - each * (sharing.length - 1) : each;
}

/** Adds the accounts that are missing, also next to concerts that exist. Returns how many. */
export async function loadDemoAccounts(
  db: Db,
  { platform = false }: { platform?: boolean } = {},
): Promise<number> {
  let added = 0;
  if (!platform)
    await endPlatformRoles(
      db,
      platformAccounts.map((one) => one.email),
    );
  for (const { organizer, ...account } of [
    ...demoAccounts,
    ...(platform ? platformAccounts : []),
  ]) {
    const organizerId =
      organizer === platformName
        ? await findPlatform(db, platformName)
        : await findOrganizer(db, organizer);
    if (!organizerId) continue;
    if (await isRegistered(db, account.email)) {
      if (organizer === platformName)
        await restoreDemoRole(db, account.email, organizerId, account.roleName);
      continue;
    }
    await addRegisteredUser(db, { ...account, organizerId, isShared: true });
    added += 1;
  }
  return added;
}
