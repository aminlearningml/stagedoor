import { ticketsLink } from "../../lib/links.ts";

/** Where a link to tickets leads. It changes nothing in the backend, so a preview does no harm. */
export const GET = (request: Request): Promise<Response> =>
  ticketsLink.keep(request);
