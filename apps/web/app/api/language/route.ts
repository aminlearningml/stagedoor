import { answerChange, isSecure, readBody } from "../../../lib/changes.ts";
import { saveLanguage } from "../../../lib/language.ts";
import { customerToken, keepLanguage } from "../../../lib/session.ts";

/** Chooses the language of this browser, and of the emails of who buys here. */
export const POST = (request: Request): Promise<Response> =>
  answerChange(request, async () => {
    const language =
      (await readBody(request))["language"] === "nl" ? "nl" : "en";
    await keepLanguage(language, isSecure(request));
    const token = await customerToken();
    // Without a session there are no emails yet. The guest gets the language when it starts.
    if (token) await saveLanguage(language, token).catch(() => {});
    return {};
  });
