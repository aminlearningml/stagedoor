import { answerChange, isSecure } from "../../../lib/changes.ts";
import { startSession } from "../../../lib/session.ts";

/** Before the first hold, so that a retry comes from the same guest (ADR-004). */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    await startSession(isSecure(request));
    return {};
  });
