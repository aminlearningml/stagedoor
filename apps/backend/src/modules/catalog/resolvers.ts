import { GraphQLError } from "graphql";
import type { Db } from "../../database.ts";
import type { QueryResolvers } from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { readCursor, writeCursor } from "./cursor.ts";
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
): Pick<QueryResolvers, "musicEvent" | "musicEvents"> {
  return {
    async musicEvents(_parent, { search, first, after }) {
      if (first < 1 || first > mostAtOnce)
        throw invalidInput(`first must be from 1 to ${mostAtOnce}`);
      const text = search ?? "";
      // PostgreSQL can't hold the character 0.
      if (Array.from(text).length > longestSearch || text.includes("\0"))
        throw invalidInput(
          `A search has at most ${longestSearch} ordinary characters`,
        );
      const position = after == null ? undefined : readCursor(after);
      if (after != null && !position) throw invalidInput("Unknown cursor");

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
  };
}

const invalidInput = (message: string) =>
  new GraphQLError(message, { extensions: { code: "invalidInput" } });
