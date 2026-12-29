import type { Request } from "express";

/** Who is calling, for every resolver. */
export interface Caller {
  /** The token of the visitor's session, if there is one. It may be old or made up. */
  sessionToken: string | undefined;
  /** The code of a link in an email. Also possibly old or made up. */
  linkCode: string | undefined;
}

export const callerOf = (request: Request): Caller => ({
  sessionToken: /^Bearer (\S+)$/i.exec(request.get("authorization") ?? "")?.[1],
  linkCode: request.get("x-link-code"),
});
