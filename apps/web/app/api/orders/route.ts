import type { PlaceOrderInput } from "../../../generated/graphql.ts";
import { BackendRefused } from "../../../lib/backend.ts";
import { answerChange, readBody } from "../../../lib/changes.ts";
import { findOpenOrder, placeOrder } from "../../../lib/orders.ts";

/** Holds tickets. Answers with the order, also when the visitor already has one. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    // The backend checks every value, so nothing here trusts this type.
    const input = (await readBody(request)) as unknown as PlaceOrderInput;
    try {
      const { id, orderStatus } = await placeOrder(input);
      // Only a retry can find an order that has ended since.
      const hasEnded = orderStatus === "expired" || orderStatus === "cancelled";
      return { orderId: id, hasEnded };
    } catch (error) {
      if (error instanceof BackendRefused && error.code === "alreadyHolding")
        return {
          code: error.code,
          orderId: await findOpenOrder(String(input.musicEventId)),
        };
      throw error;
    }
  });
