// Shows a page as our server makes it, with a made-up backend behind it. It needs no browser, so
// this is the place to test words, dates, prices and what a page shows for each status (ADR-010).
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";

const documents = JSON.parse(
  readFileSync(
    new URL("../generated/persisted-documents.json", import.meta.url),
    "utf8",
  ),
) as Record<string, string>;

/** A question that the web app asked the backend. */
export interface Asked {
  name: string;
  variables: Record<string, unknown>;
  headers: Headers;
}

/**
 * A backend that gives these answers, by the name of the query. A string is the code of a
 * refusal. It returns the list of what it was asked.
 */
export function backendAnswers(answers: Record<string, object | string>) {
  const asked: Asked[] = [];
  vi.stubEnv("BACKEND_URL", "http://backend");
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input as URL);
    const body =
      init?.method === "POST"
        ? (JSON.parse(init.body as string) as { id: string; variables: object })
        : {
            id: url.searchParams.get("id")!,
            variables: JSON.parse(
              url.searchParams.get("variables") ?? "{}",
            ) as object,
          };
    const name = /^(?:query|mutation) (\w+)/.exec(documents[body.id]!)![1]!;
    asked.push({
      name,
      variables: { ...body.variables },
      headers: new Headers(init?.headers),
    });
    const answer = answers[name];
    if (answer === undefined) throw new Error(`Nobody expected ${name}`);
    return Response.json(
      typeof answer === "string"
        ? { data: null, errors: [{ extensions: { code: answer } }] }
        : { data: answer },
    );
  });
  return asked;
}

const signs: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
};

/** The words in a piece of HTML, as someone reads them. */
const wordsIn = (html: string) =>
  html
    .replaceAll(/<svg.*?<\/svg>/gs, "")
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll(/&(?:amp|lt|gt|quot|#x27);/g, (sign) => signs[sign]!)
    .replaceAll(/\s+/g, " ")
    .trim();

/** What someone sees on a page or a part of it. */
export function shown(node: ReactNode) {
  const html = renderToStaticMarkup(node);
  const all = (pattern: RegExp) =>
    [...html.matchAll(pattern)].map((match) => wordsIn(match[1]!));
  return {
    html,
    words: wordsIn(html),
    /** The rows of all lists. */
    rows: all(/<li\b[^>]*>(.*?)<\/li>/gs),
    buttons: all(/<button\b[^>]*>(.*?)<\/button>/gs),
    drawings:
      html.match(/<svg[^>]*viewBox="(?:0 0 320|-216 0 752) 180".*?<\/svg>/gs) ??
      [],
    /** Where a link with these words leads. */
    link: (words: string) => {
      const found = [
        ...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs),
      ].find((match) => wordsIn(match[2]!) === words);
      return found?.[1]!.replaceAll("&amp;", "&");
    },
  };
}
