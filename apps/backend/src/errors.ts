import type { ErrorRequestHandler } from "express";
import { GraphQLError, type GraphQLFormattedError } from "graphql";
import { errorText, log } from "./log.ts";

// The codes of docs/conventions.md, section 4, and then the ones of RFC-002 to RFC-007.
const codes = [
  "unauthenticated",
  "forbidden",
  "notFound",
  "invalidInput",
  "queryTooExpensive",
  "soldOut",
  "seatTaken",
  "notForSale",
  "alreadyHolding",
  "keyReused",
  "paymentOpen",
  "orderClosed",
  "alreadySent",
  "resendLimit",
  "signInFailed",
  "tooManyAttempts",
  "alreadyPublished",
  "changedMeanwhile",
  "notReady",
  "notPublished",
  "exampleConcert",
  "emailTaken",
  "signInBlocked",
  "accountBlocked",
  "sharedAccount",
  "linkExpired",
  "organizerLimit",
  "organizerBlocked",
  "concertLimit",
  "concertCancelled",
  "concertStarted",
  "alreadyMoved",
  "requestClosed",
  "waitingForOrganizer",
  "requestLimit",
  "codeNotValid",
  "codeTaken",
  "codeLimit",
  "teamLimit",
  "alreadyMember",
  "linkUsed",
  "shareLimit",
  "notShareable",
  "ticketShared",
] as const;
const ourCodes: ReadonlySet<string> = new Set(codes);

/** An answer that says no, with a code for programs and a sentence for people. */
export const refusal = (code: (typeof codes)[number], message: string) =>
  new GraphQLError(message, { extensions: { code } });

/** For a mistake in one field, such as offers.0.priceInCents, so a screen can show it there. */
export const wrongField = (field: string, message: string) =>
  new GraphQLError(message, { extensions: { code: "invalidInput", field } });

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
  if (ourCodes.has(code)) {
    const field = formatted.extensions?.["field"];
    return {
      message: formatted.message,
      extensions: { code, ...(typeof field === "string" && { field }) },
    };
  }
  if (badRequestCodes.has(code)) {
    return {
      message: "The request is not valid",
      extensions: { code: "invalidInput" },
    };
  }
  log("error", "request failed", { error: errorText(originalOf(error)) });
  return { message: "Something went wrong", extensions: { code: "internal" } };
}

/**
 * A request that fails before GraphQL sees it, such as broken JSON. The error carries the
 * sent text, so we never log it for a request that was at fault.
 */
export const requestError: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  const status = statusOf(error);
  const fault = status >= 400 && status < 500;
  if (!fault) log("error", "request failed", { error: errorText(error) });
  response.status(fault ? status : 500).json({
    errors: [
      fault
        ? {
            message: "The request is not valid",
            extensions: { code: "invalidInput" },
          }
        : { message: "Something went wrong", extensions: { code: "internal" } },
    ],
  });
};

const statusOf = (error: unknown): number =>
  error instanceof Error && "status" in error ? Number(error.status) : 500;

const originalOf = (error: unknown): unknown =>
  error instanceof Error && "originalError" in error
    ? (error.originalError ?? error)
    : error;
