import { answerChange, readBody } from "../../../lib/changes.ts";
import { acceptTeam } from "../../../lib/links.ts";

/** Not under /api: the browser sends the code of the link only below /join. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { mark } = await readBody(request);
    return { organizerId: await acceptTeam(mark) };
  });
