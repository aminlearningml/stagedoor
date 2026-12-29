import type { ShareTicketInput } from "../../../../../generated/graphql.ts";
import { answerChange, readBody } from "../../../../../lib/changes.ts";
import { shareTicket } from "../../../../../lib/links.ts";

/** Makes a link for a friend. The answer is the only place that ever has its code. */
export const POST = (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> =>
  answerChange(request, async () => {
    const { kind, label } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    const linkCode = await shareTicket({
      ticketId: (await params).id,
      kind,
      label,
    } as ShareTicketInput);
    return { linkCode };
  });
