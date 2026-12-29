import { answerChange, readBody } from "../../../lib/changes.ts";
import { acceptTickets } from "../../../lib/links.ts";

/** Not under /api: the browser sends the code of the link only below /tickets-for-you. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const body = await readBody(request);
    // The backend checks the address, so nothing here trusts this type.
    const email = body["email"] as string | undefined;
    return { orderId: await acceptTickets(body, email) };
  });
