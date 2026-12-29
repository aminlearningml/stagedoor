import { answerChange } from "../../../../../lib/changes.ts";
import { cancelOrder } from "../../../../../lib/orders.ts";

/** Lets go of a hold. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    await cancelOrder((await params).id);
    return {};
  });
