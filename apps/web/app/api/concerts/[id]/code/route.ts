import { answerChange, readBody } from "../../../../../lib/changes.ts";
import { BackendRefused } from "../../../../../lib/backend.ts";
import { findDiscount } from "../../../../../lib/seats.ts";

/** What the tickets of a concert cost with a discount code, which stays out of our own address. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    const { code } = await readBody(request);
    const offers = await findDiscount((await params).id, String(code));
    if (!offers) throw new BackendRefused("codeNotValid");
    return {
      prices: Object.fromEntries(
        offers.map((offer) => [offer.offerId, offer.priceInCents]),
      ),
    };
  });
