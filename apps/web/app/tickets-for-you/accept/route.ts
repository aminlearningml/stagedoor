import { answerChange, readBody } from "../../../lib/changes.ts";
import { acceptTickets } from "../../../lib/links.ts";

/** Not under /api: the browser sends the code of the link only below /tickets-for-you. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { mark, isGuest, email } = await readBody(request);
    // The backend checks the address, so nothing here trusts this type.
    return {
      orderId: await acceptTickets(mark, isGuest, email as string | undefined),
    };
  });
