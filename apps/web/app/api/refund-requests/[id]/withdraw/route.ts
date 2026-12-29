import { answerChange } from "../../../../../lib/changes.ts";
import { withdrawRefundRequest } from "../../../../../lib/orders.ts";

/** Takes back a request that nobody answered yet. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    await withdrawRefundRequest((await params).id);
    return {};
  });
