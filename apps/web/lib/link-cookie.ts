import { cookies } from "next/headers";

/**
 * Takes the code of a link out of the address: it goes into a cookie that scripts can't read,
 * and that the browser sends only to the pages that need it.
 */
export const linkCookie = (name: string) => ({
  keep: async (
    request: Request,
    { path, location }: { path: string; location: string },
  ): Promise<Response> => {
    const code = new URL(request.url).searchParams.get("code") ?? "";
    (await cookies()).set(
      name,
      // The page says the same about a code that can't be right as about an old one.
      /^[\w-]{1,100}$/.test(code) ? code : "none",
      {
        // Without an end, so it is gone when the browser closes.
        httpOnly: true,
        sameSite: "lax",
        // No origin here: a browser doesn't send one when someone follows a link.
        secure: request.headers.get("x-forwarded-proto") === "https",
        path,
      },
    );
    return new Response(null, {
      status: 303,
      headers: {
        location,
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      },
    });
  },

  read: async (): Promise<string | undefined> =>
    (await cookies()).get(name)?.value,

  /** Once the code is used. The path must be the one it was kept with. */
  forget: async (path: string): Promise<void> => {
    (await cookies()).delete({ name, path });
  },
});
