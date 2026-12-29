import { answerChange } from "../../../../../lib/changes.ts";
import { withdrawTicketLink } from "../../../../../lib/links.ts";
import { asCustomerChange } from "../../../../../lib/session.ts";

/** Takes back the link of a customer. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    await withdrawTicketLink((await params).id, await asCustomerChange());
    return {};
  });
