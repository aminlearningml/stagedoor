import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  MutationResolvers,
  OrganizerMusicEvent,
  QueryResolvers,
} from "../../generated/graphql.ts";
import { readId, writeId } from "../../ids.ts";
import {
  currentDashboardUser,
  currentPlatformUser,
  findPermissions,
  isBarredAsShared,
  type Permission,
} from "../identity/index.ts";
import { findBalances, findEntries, type FindReady } from "./balance.ts";
import { price } from "./money.ts";
import { findPayoutAccount, findPayouts, setPayoutAccount } from "./payouts.ts";
import { endPromotion, findPromotions, startPromotion } from "./promotions.ts";
import { changeSettings, currentSettings } from "./settings.ts";

/** Concerts as their organiser sees them: Catalog knows, so the caller passes it in. */
export type ShowConcerts = (
  db: Db,
  musicEventIds: string[],
  permissions: ReadonlySet<Permission>,
  userId: string,
) => Promise<OrganizerMusicEvent[]>;

const mostAtOnce = 50;

export function billingQueries(
  db: Db,
  {
    findReady,
    showConcerts,
  }: { findReady: FindReady; showConcerts: ShowConcerts },
): Pick<
  QueryResolvers,
  | "siteSettings"
  | "platformSettings"
  | "feePromotions"
  | "organizerFinance"
  | "balanceEntries"
> {
  /** Null for someone who doesn't work there, like the lists of its concerts. */
  const open = async (caller: Caller, readableId: string) => {
    const userId = await currentDashboardUser(db, caller);
    const organizerId = readId("Organization", readableId);
    const permissions =
      organizerId && (await findPermissions(db, userId, organizerId));
    if (!permissions) return null;
    if (!permissions.has("Payout.view"))
      throw refusal("forbidden", "Your role doesn't allow this");
    return { userId, organizerId, permissions };
  };
  return {
    siteSettings: async () => ({
      languages: (await currentSettings(db)).languages,
    }),
    async platformSettings(_parent, _input, caller) {
      await currentPlatformUser(db, caller, "PlatformSettings.view");
      return currentSettings(db);
    },
    async feePromotions(_parent, _input, caller) {
      await currentPlatformUser(db, caller, "PlatformSettings.view");
      return findPromotions(db);
    },
    async organizerFinance(_parent, input, caller) {
      const found = await open(caller, input.organizerId);
      if (!found) return null;
      const { organizerId } = found;
      return {
        balances: await findBalances(db, organizerId, findReady),
        payoutAccount: await findPayoutAccount(db, organizerId),
        payouts: await findPayouts(db, organizerId),
      };
    },
    async balanceEntries(_parent, { organizerId, first, after }, caller) {
      const found = await open(caller, organizerId);
      if (!found) return null;
      if (first < 1 || first > mostAtOnce)
        throw refusal("invalidInput", `first must be from 1 to ${mostAtOnce}`);
      const last = after == null ? undefined : readId("BalanceEntry", after);
      if (after != null && !last)
        throw refusal("invalidInput", "Unknown cursor");
      const rows = await findEntries(db, found.organizerId, last, first + 1);
      const page = rows.slice(0, first);
      const concerts = await showConcerts(
        db,
        [...new Set(page.map((row) => row.musicEventId))],
        found.permissions,
        found.userId,
      );
      return {
        entries: page.map((row) => ({
          id: row.id,
          dateCreated: row.dateCreated,
          kind: row.kind,
          musicEvent: concerts.find((one) => one.id === row.musicEventId)!,
          amountInCents: row.amountInCents,
          amount: price(row.amountInCents),
          priceCurrency: row.priceCurrency,
          payoutId: row.payoutId && writeId("Payout", row.payoutId),
        })),
        nextCursor:
          rows.length > first ? writeId("BalanceEntry", page.at(-1)!.id) : null,
      };
    },
  };
}

export function billingChanges(
  db: Db,
): Pick<
  MutationResolvers,
  | "changePlatformSettings"
  | "startFeePromotion"
  | "endFeePromotion"
  | "setPayoutAccount"
> {
  const admin = (caller: Caller) =>
    currentPlatformUser(db, caller, "PlatformSettings.edit");
  return {
    changePlatformSettings: async (_parent, { input }, caller) =>
      changeSettings(db, await admin(caller), input),
    startFeePromotion: async (_parent, { input }, caller) =>
      startPromotion(db, await admin(caller), input),
    endFeePromotion: async (_parent, { input }, caller) =>
      endPromotion(db, await admin(caller), input.feePromotionId),
    async setPayoutAccount(_parent, { input }, caller) {
      const userId = await currentDashboardUser(db, caller);
      const organizerId = readId("Organization", input.organizerId);
      const permissions =
        organizerId && (await findPermissions(db, userId, organizerId));
      if (!permissions)
        throw refusal("notFound", "We can't find this organiser");
      if (!permissions.has("PayoutAccount.edit"))
        throw refusal("forbidden", "Your role doesn't allow this");
      if (await isBarredAsShared(db, userId, "PayoutAccount.edit"))
        throw refusal(
          "sharedAccount",
          "A shared demo account can't do this: make your own account",
        );
      return setPayoutAccount(db, userId, organizerId, input);
    },
  };
}
