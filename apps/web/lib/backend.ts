import type { TypedDocumentString } from "../generated/graphql.ts";
import { logError } from "./log.ts";

/** The backend answered, and said no. */
export class BackendRefused extends Error {
  readonly code: string | undefined;
  constructor(code: string | undefined) {
    super(`the backend refused the question: ${code}`);
    this.code = code;
  }
}

/** Asks the backend one of the known queries. Throws when there is no usable answer. */
export async function askBackend<Data, Variables>(
  query: TypedDocumentString<Data, Variables>,
  variables: Variables,
): Promise<Data> {
  const backendUrl = process.env["BACKEND_URL"];
  if (!backendUrl) throw new Error("The setting BACKEND_URL is missing");
  const url = new URL("/graphql", backendUrl);
  url.searchParams.set("id", query["__meta__"]!["hash"] as string);
  url.searchParams.set("variables", JSON.stringify(variables));
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const body = (await response.json()) as {
      data?: Data | null;
      errors?: { extensions?: { code?: string } }[];
    };
    if (body.data && !body.errors) return body.data;
    const code = body.errors?.[0]?.extensions?.code;
    throw new BackendRefused(code);
  } catch (error) {
    // A failed fetch says why only in its cause.
    const cause =
      error instanceof Error && error.cause instanceof Error
        ? error.cause.message
        : undefined;
    logError("no answer from the backend", { error: String(error), cause });
    throw error;
  }
}
