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

/** Shows the backend that the web app is asking (ADR-006). */
export function appKeyHeader(): { "x-app-key": string } {
  const appKey = process.env["WEB_APP_KEY"];
  if (!appKey) throw new Error("The setting WEB_APP_KEY is missing");
  return { "x-app-key": appKey };
}

// Answers that belong to normal use. Anything else is worth a line in the log.
const usual = new Set([
  "unauthenticated",
  "notFound",
  "soldOut",
  "notForSale",
  "alreadyHolding",
  "paymentOpen",
  "orderClosed",
  "alreadySent",
  "resendLimit",
]);

/**
 * Asks the backend one of the known queries, or sends it a known change. Throws when there is
 * no usable answer.
 */
export async function askBackend<Data, Variables>(
  query: TypedDocumentString<Data, Variables>,
  variables: Variables,
  {
    token,
    linkCode,
    isChange = false,
  }: {
    token?: string;
    /** In a header, because the address of a question could end up in a log. */
    linkCode?: string;
    isChange?: boolean;
  } = {},
): Promise<Data> {
  const backendUrl = process.env["BACKEND_URL"];
  if (!backendUrl) throw new Error("The setting BACKEND_URL is missing");
  const url = new URL("/graphql", backendUrl);
  const id = query["__meta__"]!["hash"] as string;
  if (!isChange) {
    url.searchParams.set("id", id);
    url.searchParams.set("variables", JSON.stringify(variables));
  }
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        ...appKeyHeader(),
        ...(token && { authorization: `Bearer ${token}` }),
        ...(linkCode && { "x-link-code": linkCode }),
        ...(isChange && { "content-type": "application/json" }),
      },
      ...(isChange && {
        method: "POST",
        body: JSON.stringify({ id, variables }),
      }),
      signal: AbortSignal.timeout(5000),
    });
    // Not about the visitor: a visitor without a session gets a code in a normal answer.
    if (response.status === 401) throw new Error("the app key is refused");
    const body = (await response.json()) as {
      data?: Data | null;
      errors?: { extensions?: { code?: string } }[];
    };
    if (body.data && !body.errors) return body.data;
    const code = body.errors?.[0]?.extensions?.code;
    throw new BackendRefused(code);
  } catch (error) {
    if (error instanceof BackendRefused && usual.has(error.code ?? ""))
      throw error;
    // A failed fetch says why only in its cause.
    const cause =
      error instanceof Error && error.cause instanceof Error
        ? error.cause.message
        : undefined;
    logError("no answer from the backend", { error: String(error), cause });
    throw error;
  }
}
