import type { PayOrderInput } from "../../../../../generated/graphql.ts";
import { answerChange, readBody } from "../../../../../lib/changes.ts";
import { payOrder } from "../../../../../lib/orders.ts";

/** Pays for a held order. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    const { email, outcome } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await payOrder({
      orderId: (await params).id,
      email,
      outcome,
    } as PayOrderInput);
    return {};
  });
