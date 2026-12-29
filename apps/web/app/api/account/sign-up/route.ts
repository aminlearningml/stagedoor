import type { SignUpInput } from "../../../../generated/graphql.ts";
import { signUp } from "../../../../lib/accounts.ts";
import { answerChange, isSecure, readBody } from "../../../../lib/changes.ts";

/** Makes an account, and signs in with it. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { name, email, passphrase, addsGuestOrders } =
      await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await signUp(
      { name, email, passphrase, addsGuestOrders } as SignUpInput,
      isSecure(request),
    );
    return {};
  });
