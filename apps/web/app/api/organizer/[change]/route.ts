import { answerChange, readBody } from "../../../../lib/changes.ts";
import { organizerChanges } from "../../../../lib/organizer-changes.ts";

/** Every change of the organiser pages. */
export const POST = async (
  request: Request,
  { params }: { params: Promise<{ change: string }> },
): Promise<Response> => {
  const { change } = await params;
  if (!Object.hasOwn(organizerChanges, change))
    return new Response(null, { status: 404 });
  return answerChange(request, async () =>
    organizerChanges[change]!(await readBody(request)),
  );
};
