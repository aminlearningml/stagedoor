import type { SystemPart, SystemPartName } from "./generated/graphql.ts";
import { errorText, log } from "./log.ts";

/** How to ask each part. A check that throws means the part doesn't work. */
export type PartChecks = Record<SystemPartName, () => Promise<void>>;

export async function systemParts(checks: PartChecks): Promise<SystemPart[]> {
  const names = Object.keys(checks) as SystemPartName[];
  return Promise.all(
    names.map(async (name) => {
      try {
        await checks[name]();
        return { name, works: true };
      } catch (error) {
        log("error", "a part does not work", {
          part: name,
          error: errorText(error),
        });
        return { name, works: false };
      }
    }),
  );
}
