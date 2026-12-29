import type { CreateOrganizerInput } from "../../../../generated/graphql.ts";
import { createOrganizer } from "../../../../lib/accounts.ts";
import { answerChange, readBody } from "../../../../lib/changes.ts";

/** Starts an organiser for whoever is signed in. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const { name } = await readBody(request);
    // The backend checks every value, so nothing here trusts this type.
    await createOrganizer({ name } as CreateOrganizerInput);
    return {};
  });
