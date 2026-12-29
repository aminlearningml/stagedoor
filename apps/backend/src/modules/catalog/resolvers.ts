import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type { QueryResolvers } from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { currentDashboardUser, findPermissions } from "../identity/index.ts";
import { readCursor, writeCursor } from "./cursor.ts";
import {
  atOneMoment,
  completeForOrganizer,
  findForOrganizer,
  findOneForOrganizer,
} from "./organizer-queries.ts";
import {
  complete,
  databaseNow,
  findPublished,
  findUpcoming,
} from "./queries.ts";

const mostAtOnce = 50;
const longestSearch = 100;

export function catalogQueries(
  db: Db,
): Pick<
  QueryResolvers,
  "musicEvent" | "musicEvents" | "organizerMusicEvent" | "organizerMusicEvents"
> {
  return {
    async musicEvents(_parent, { search, first, after }) {
      checkFirst(first);
      const text = search ?? "";
      // PostgreSQL can't hold the character 0.
      if (Array.from(text).length > longestSearch || text.includes("\0"))
        throw invalidInput(
          `A search has at most ${longestSearch} ordinary characters`,
        );
      const position = readAfter(after);

      const now = await databaseNow(db);
      // One more than asked for tells us whether there is a next page.
      const rows = await findUpcoming(db, now, {
        words: text.split(/\s+/).filter(Boolean),
        after: position,
        limit: first + 1,
      });
      const page = rows.slice(0, first);
      const last = page.at(-1)?.musicEvent;
      return {
        musicEvents: await complete(db, now, page),
        nextCursor: rows.length > first && last ? writeCursor(last) : null,
      };
    },

    // Null both for a wrong ID and for a concert that isn't published: they look the same.
    async musicEvent(_parent, { id }) {
      const uuid = readId("MusicEvent", id);
      if (!uuid) return null;
      const now = await databaseNow(db);
      const [found] = await complete(
        db,
        now,
        await findPublished(db, now, uuid),
      );
      return found ?? null;
    },

    async organizerMusicEvents(
      _parent,
      { list, first, after, ...ids },
      caller,
    ) {
      const userId = await currentDashboardUser(db, caller);
      const organizerId = readId("Organization", ids.organizerId);
      const permissions =
        organizerId && (await checkMayView(db, userId, organizerId));
      if (!permissions)
        throw refusal("notFound", "We can't find this organiser");
      checkFirst(first);
      const position = readAfter(after);

      return atOneMoment(db, async (transaction) => {
        const now = await databaseNow(transaction);
        const rows = await findForOrganizer(transaction, now, {
          organizerId,
          list,
          after: position,
          limit: first + 1,
        });
        const page = rows.slice(0, first);
        const last = page.at(-1)?.musicEvent;
        return {
          musicEvents: await completeForOrganizer(
            transaction,
            now,
            page,
            permissions,
          ),
          nextCursor: rows.length > first && last ? writeCursor(last) : null,
        };
      });
    },

    // Null for a wrong ID, for one that is gone and for another organiser: they look the same.
    async organizerMusicEvent(_parent, { id }, caller) {
      const userId = await currentDashboardUser(db, caller);
      const uuid = readId("MusicEvent", id);
      if (!uuid) return null;
      return atOneMoment(db, async (transaction) => {
        const now = await databaseNow(transaction);
        const rows = await findOneForOrganizer(transaction, now, uuid);
        const [row] = rows;
        const permissions =
          row &&
          (await checkMayView(transaction, userId, row.musicEvent.organizerId));
        if (!permissions) return null;
        const [found] = await completeForOrganizer(
          transaction,
          now,
          rows,
          permissions,
        );
        return found ?? null;
      });
    },
  };
}

const invalidInput = (message: string) => refusal("invalidInput", message);

function checkFirst(first: number): void {
  if (first < 1 || first > mostAtOnce)
    throw invalidInput(`first must be from 1 to ${mostAtOnce}`);
}

function readAfter(after: string | null | undefined) {
  if (after == null) return undefined;
  const position = readCursor(after);
  if (!position) throw invalidInput("Unknown cursor");
  return position;
}

/** Undefined for someone who doesn't work there, which must look the same as "doesn't exist". */
async function checkMayView(db: Db, userId: string, organizerId: string) {
  const permissions = await findPermissions(db, userId, organizerId);
  if (permissions && !permissions.has("MusicEvent.view"))
    throw refusal("forbidden", "Your role doesn't allow this");
  return permissions;
}
