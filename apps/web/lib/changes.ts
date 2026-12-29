import { BackendRefused } from "./backend.ts";

/** The site that a request came from, as the browser says. A script can't change this. */
const originOf = (request: Request): URL | null => {
  const origin = request.headers.get("origin");
  return origin && URL.canParse(origin) ? new URL(origin) : null;
};

/** Whether the visitor's browser reached us over HTTPS. */
export const isSecure = (request: Request): boolean =>
  originOf(request)?.protocol === "https:";

/**
 * Does a change for the browser. Only our own pages may ask for one (ADR-006): otherwise
 * another site could let its visitors order here without knowing it.
 */
export async function answerChange(
  request: Request,
  change: () => Promise<object>,
): Promise<Response> {
  const host = request.headers.get("host");
  if (!host || originOf(request)?.host !== host)
    return Response.json({ code: "forbidden" }, { status: 403 });
  try {
    return answer(await change(), 200);
  } catch (error) {
    // The backend said no, for a reason that the page explains.
    if (error instanceof BackendRefused && error.code !== "internal")
      return answer(
        { code: error.code, ...(error.field && { field: error.field }) },
        409,
      );
    // Nobody knows whether the change was made. lib/backend.ts logged why.
    return answer({ code: "noAnswer" }, 502);
  }
}

const answer = (body: object, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** The body of a request, or nothing usable. The backend checks what is in it. */
export async function readBody(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? { ...body } : {};
  } catch {
    return {};
  }
}
