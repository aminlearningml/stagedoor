import { cookies } from "next/headers";

// The code of a link in an email. It gives the right to look at one order (RFC-003).
const cookieName = "link";

const pageOf = (orderId: string) => `/orders/${encodeURIComponent(orderId)}`;

/**
 * Takes the code out of the address: it goes into a cookie that scripts can't read, and that the
 * browser sends only to the page of this order. The answer goes on to that page.
 */
export async function keepLinkCode(
  request: Request,
  orderId: string,
): Promise<Response> {
  const code = new URL(request.url).searchParams.get("code") ?? "";
  (await cookies()).set(
    cookieName,
    // The page says the same about a code that can't be right as about an old one.
    /^[\w-]{1,100}$/.test(code) ? code : "none",
    {
      // Without an end, so it is gone when the browser closes.
      httpOnly: true,
      sameSite: "lax",
      // No origin here: a browser doesn't send one when someone follows a link.
      secure: request.headers.get("x-forwarded-proto") === "https",
      path: pageOf(orderId),
    },
  );
  return new Response(null, {
    status: 303,
    headers: {
      location: pageOf(orderId),
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

/** The code that came with a link to this order, if any. */
export const linkCode = async (): Promise<string | undefined> =>
  (await cookies()).get(cookieName)?.value;
