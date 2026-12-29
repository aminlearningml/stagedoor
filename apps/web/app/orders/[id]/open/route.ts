import { keepLinkCode } from "../../../../lib/order-link.ts";

/** Where the link in the email leads. It changes nothing in the backend, so a scanner does no harm. */
export const GET = async (
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> => keepLinkCode(request, (await params).id);
