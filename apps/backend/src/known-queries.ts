import type { RequestHandler } from "express";
import { readFileSync } from "node:fs";

/** Query ID to query text. The web app's build writes such a list (ADR-006). */
export type KnownQueries = Record<string, string>;

/** The queries of all these files together. An ID is the hash of its query, so none can clash. */
export function readKnownQueries(files: string[]): KnownQueries {
  return Object.assign(
    {},
    ...files.map(
      (file) => JSON.parse(readFileSync(file, "utf8")) as KnownQueries,
    ),
  ) as KnownQueries;
}

/**
 * Accepts only queries we know in advance. The caller sends the ID, and we put in the text:
 * as a GET for a query, so that it can be cached, or as a POST for a change.
 */
export function onlyKnownQueries(known: KnownQueries): RequestHandler {
  return (request, response, next) => {
    const isGet = request.method === "GET";
    const sent = (isGet ? request.query : (request.body ?? {})) as Record<
      string,
      unknown
    >;
    const id = sent["id"];
    const query =
      typeof id === "string" && Object.hasOwn(known, id)
        ? known[id]
        : undefined;
    if (!query) {
      response.status(400).json({
        errors: [
          { message: "Unknown query", extensions: { code: "invalidInput" } },
        ],
      });
      return;
    }
    const variables = sent["variables"];
    if (isGet) {
      const search = new URLSearchParams({ query });
      if (typeof variables === "string") search.set("variables", variables);
      request.url = `/?${search}`;
      // Apollo asks for this header as protection against requests forged by another site.
      // Only the web app calls us, and only with queries from the list.
      request.headers["apollo-require-preflight"] = "true";
    } else {
      // Apollo refuses the word "variables" without a value.
      request.body = variables === undefined ? { query } : { query, variables };
    }
    next();
  };
}
