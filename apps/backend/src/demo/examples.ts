// An own organiser, a blocked one and a blocked account, so that support and admin have something
// to look at (RFC-005, section 10). Nobody can sign in to these: they have no password.
import type { Db } from "../database.ts";
import {
  addMusicEvents,
  addOffers,
  addPerformers,
  currencyOf,
} from "../modules/catalog/index.ts";
import { saveTerms } from "../modules/billing/index.ts";
import {
  addAccountWithoutPassword,
  addOrganizations,
  addOwner,
} from "../modules/identity/index.ts";
import { addStock, addStockPools } from "../modules/inventory/index.ts";
import { venues, type VenueKey } from "./venues.ts";

const day = 86_400_000;

export async function loadExamples(
  db: Db,
  now: Date,
  ids: {
    placeIds: ReadonlyMap<VenueKey, string>;
    groupIds: ReadonlyMap<string, string>;
  },
): Promise<void> {
  const ana = await addAccountWithoutPassword(db, {
    name: "Ana Jansen",
    email: "ana.jansen@example.com",
  });
  const [organizerId] = (await addOrganizations(db, [
    { name: "Ana Live" },
  ])) as [string];
  await addOwner(db, ana, organizerId);

  const venue: VenueKey = "paradiso";
  const [[musicGroupId, artist]] = [...ids.groupIds].map(
    ([name, id]) => [id, name] as const,
  ) as [readonly [string, string]];
  const concert = async (
    name: string,
    inDays: number,
    options: { isPublished: boolean; left: number },
  ) => {
    const [musicEventId] = (await addMusicEvents(db, [
      {
        organizerId,
        placeId: ids.placeIds.get(venue)!,
        name: `${artist}: ${name}`,
        startDate: new Date(now.getTime() + inDays * day),
        datePublished: options.isPublished ? now : null,
        eventStatus: "scheduled",
        createdByUserId: ana,
      },
    ])) as [string];
    if (options.isPublished)
      await saveTerms(db, {
        musicEventId,
        organizerId,
        priceCurrency: currencyOf(venues[venue].addressCountry),
      });
    await addPerformers(db, [{ musicEventId, musicGroupId, position: 0 }]);
    const [offerId] = (await addOffers(db, [
      {
        musicEventId,
        name: "Standing",
        priceInCents: 1750,
        priceCurrency: currencyOf(venues[venue].addressCountry),
        validFrom: new Date(now.getTime() - day),
        offerStatus: "active",
      },
    ])) as [string];
    const capacity = 200;
    const [stockPoolId] = (await addStockPools(db, [
      { musicEventId, name: "Places", capacity, available: options.left },
    ])) as [string];
    await addStock(db, [
      {
        offerId,
        musicEventId,
        stockPoolId,
        capacity,
        available: options.left,
      },
    ]);
  };
  await concert("living room set", 40, { isPublished: false, left: 200 });
  await concert("release night", 25, { isPublished: true, left: 140 });
  await concert("one more time", 12, { isPublished: true, left: 6 });

  await addOrganizations(db, [
    { name: "Midnight Signal Events", organizationStatus: "suspended" },
  ]);
  await addAccountWithoutPassword(db, {
    name: "Bram Mulder",
    email: "bram.mulder@example.com",
    isBlocked: true,
  });
}
