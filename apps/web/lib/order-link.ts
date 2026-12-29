import { linkCookie } from "./link-cookie.ts";

const pageOf = (orderId: string) => `/orders/${encodeURIComponent(orderId)}`;

// The code of a link in an email. It gives the right to look at one order (RFC-003).
const { keep, read } = linkCookie("link");

/** Takes the code out of the address, and goes on to the page of this order. */
export const keepLinkCode = (
  request: Request,
  orderId: string,
): Promise<Response> =>
  keep(request, { path: pageOf(orderId), location: pageOf(orderId) });

/** The code that came with a link to this order, if any. */
export const linkCode = read;
