import { graphql } from "../generated/index.ts";
import { askBackend } from "./backend.ts";

const site = graphql(`
  query SiteSettings {
    siteSettings {
      languages
    }
  }
`);
const set = graphql(`
  mutation SetLanguage($input: SetLanguageInput!) {
    setLanguage(input: $input)
  }
`);

/** Such as ["en", "nl"]. An admin chooses them. */
export const findSiteLanguages = async (): Promise<string[]> =>
  (await askBackend(site, {})).siteSettings.languages;

/** So that the emails of this guest or account come in this language. */
export const saveLanguage = async (
  language: string,
  token: string,
): Promise<void> => {
  await askBackend(set, { input: { language } }, { token, isChange: true });
};
