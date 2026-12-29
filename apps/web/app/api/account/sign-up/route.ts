import type { SignUpInput } from "../../../../generated/graphql.ts";
import { signUp } from "../../../../lib/accounts.ts";
import { BackendRefused } from "../../../../lib/backend.ts";
import { answerChange, isSecure, readBody } from "../../../../lib/changes.ts";
import { countGuestOrders } from "../../../../lib/orders.ts";

/** Makes an account, and signs in with it. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { name, email, passphrase, addsGuestOrders } =
      await readBody(request);
    // Ordered in another tab after this page opened.
    if (addsGuestOrders === undefined && (await countGuestOrders()).count > 0)
      throw new BackendRefused("ordersNotAsked");
    // The backend checks every value, so nothing here trusts this type.
    await signUp(
      {
        name,
        email,
        passphrase,
        addsGuestOrders: addsGuestOrders ?? false,
      } as SignUpInput,
      isSecure(request),
    );
    return {};
  });
