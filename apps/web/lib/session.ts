import { cookies } from "next/headers";
import { graphql } from "../generated/index.ts";
import { askBackend } from "./backend.ts";

const cookieName = "session";

const start = graphql(`
  mutation StartGuestSession {
    startGuestSession {
      token
      expires
    }
  }
`);

/** The token of the visitor's session, if there is one. Never pass it to the browser's code. */
export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(cookieName)?.value;
}

/** Gives the visitor a session of 7 days, or their own session 7 days again. */
export async function startSession(isSecure: boolean): Promise<void> {
  const token = await sessionToken();
  const { startGuestSession } = await askBackend(
    start,
    {},
    { ...(token && { token }), isChange: true },
  );
  (await cookies()).set(cookieName, startGuestSession.token, {
    expires: new Date(startGuestSession.expires),
    // Scripts can't read it, and another site can't send it along with a change.
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
  });
}
