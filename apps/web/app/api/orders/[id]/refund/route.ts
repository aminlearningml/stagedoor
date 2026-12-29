import type { RequestRefundInput } from "../../../../../generated/graphql.ts";
import { answerChange, readBody } from "../../../../../lib/changes.ts";
import { requestRefund } from "../../../../../lib/orders.ts";

/** Asks money back for some tickets of an order. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    const { ticketIds, reason } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await requestRefund({
      orderId: (await params).id,
      ticketIds,
      reason,
    } as RequestRefundInput);
    return {};
  });
