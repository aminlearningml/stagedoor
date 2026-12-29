import { resetPassword } from "../../../lib/accounts.ts";
import { answerChange, readBody } from "../../../lib/changes.ts";

/** Not under /api: the browser sends the code of the link only below /reset-password. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { newPassphrase } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await resetPassword(newPassphrase as string);
    return {};
  });
