import type { ChangePasswordInput } from "../../../../generated/graphql.ts";
import { changePassword } from "../../../../lib/accounts.ts";
import { answerChange, readBody } from "../../../../lib/changes.ts";

/** Changes the password of whoever is signed in. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { currentPassphrase, newPassphrase } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await changePassword({
      currentPassphrase,
      newPassphrase,
    } as ChangePasswordInput);
    return {};
  });
