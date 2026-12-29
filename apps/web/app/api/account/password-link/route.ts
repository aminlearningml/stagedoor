import type { RequestPasswordResetInput } from "../../../../generated/graphql.ts";
import { requestPasswordReset } from "../../../../lib/accounts.ts";
import { answerChange, readBody } from "../../../../lib/changes.ts";

/** Sends a link for a new password. The answer never tells whether the account exists. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { email } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await requestPasswordReset({ email } as RequestPasswordResetInput);
    return {};
  });
