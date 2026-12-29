import { signOut } from "../../../../lib/accounts.ts";
import { answerChange } from "../../../../lib/changes.ts";

export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    await signOut();
    return {};
  });
