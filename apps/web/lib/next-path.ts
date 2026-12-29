/**
 * Where someone goes after signing in: only a page of our own that needs it. Anything else,
 * such as an address of another site, becomes the page of the account.
 */
export const nextPath = (wanted: unknown): string =>
  typeof wanted === "string" &&
  /^\/(?:account|admin|concerts|dashboard|inbox|join|orders|tickets-for-you)(?:\/\w+)*$/.test(
    wanted,
  )
    ? wanted
    : "/account";

/** The address of the page to sign in, which leads back to this page. */
export const signInPath = (next: string): string =>
  `/sign-in?${new URLSearchParams({ next })}`;
