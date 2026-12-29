import type { SignInInput } from "../../../../generated/graphql.ts";
import { signIn } from "../../../../lib/accounts.ts";
import { answerChange, isSecure, readBody } from "../../../../lib/changes.ts";

/** The answer never has the token: it goes into a cookie that scripts can't read. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { email, passphrase } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await signIn({ email, passphrase } as SignInInput, isSecure(request));
    return {};
  });
