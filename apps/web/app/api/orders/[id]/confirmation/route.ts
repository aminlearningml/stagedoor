import type { ResendConfirmationInput } from "../../../../../generated/graphql.ts";
import { answerChange, readBody } from "../../../../../lib/changes.ts";
import { resendConfirmation } from "../../../../../lib/orders.ts";

/** Sends the confirmation again, to a corrected address. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    const { email } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await resendConfirmation({
      orderId: (await params).id,
      email,
    } as ResendConfirmationInput);
    return {};
  });
