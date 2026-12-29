import { keepResetCode } from "../../lib/accounts.ts";

/** Where the link in the email leads. It changes nothing in the backend, so a scanner does no harm. */
export const GET = (request: Request): Promise<Response> =>
  keepResetCode(request);
