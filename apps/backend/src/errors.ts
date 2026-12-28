import type { GraphQLFormattedError } from "graphql";
import { errorText, log } from "./log.ts";

// The codes of docs/conventions.md, section 4. A module adds its own, such as soldOut.
const ourCodes = new Set([
  "unauthenticated",
  "forbidden",
  "notFound",
  "invalidInput",
  "queryTooExpensive",
]);
// Apollo's codes for a request that we could not accept.
const badRequestCodes = new Set([
  "BAD_USER_INPUT",
  "BAD_REQUEST",
  "GRAPHQL_VALIDATION_FAILED",
]);

/** Never lets a query, a value or our code reach the caller. */
export function formatError(
  formatted: GraphQLFormattedError,
  error: unknown,
): GraphQLFormattedError {
  const code = String(formatted.extensions?.["code"]);
  if (ourCodes.has(code))
    return { message: formatted.message, extensions: { code } };
  if (badRequestCodes.has(code)) {
    return {
      message: "The request is not valid",
      extensions: { code: "invalidInput" },
    };
  }
  log("error", "request failed", { error: errorText(originalOf(error)) });
  return { message: "Something went wrong", extensions: { code: "internal" } };
}

const originalOf = (error: unknown): unknown =>
  error instanceof Error && "originalError" in error
    ? (error.originalError ?? error)
    : error;
