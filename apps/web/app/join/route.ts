import { teamLink } from "../../lib/links.ts";

/** Where a link to a team leads. It changes nothing in the backend, so a preview does no harm. */
export const GET = (request: Request): Promise<Response> =>
  teamLink.keep(request);
