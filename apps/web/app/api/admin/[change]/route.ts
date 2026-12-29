import { adminChanges } from "../../../../lib/admin.ts";
import { answerChange, readBody } from "../../../../lib/changes.ts";

/** Every change and search of the pages of support and admin. */
export const POST = async (
  request: Request,
  { params }: { params: Promise<{ change: string }> },
): Promise<Response> => {
  const { change } = await params;
  if (!Object.hasOwn(adminChanges, change))
    return new Response(null, { status: 404 });
  return answerChange(request, async () =>
    adminChanges[change]!(await readBody(request)),
  );
};
