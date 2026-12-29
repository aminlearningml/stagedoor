// The language of the emails of a person (RFC-007, section 12).
import { eq } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { wrongField } from "../../errors.ts";
import { currentCustomer } from "./sessions.ts";
import { user } from "./tables.ts";

export async function findLanguage(db: Db, userId: string): Promise<string> {
  const [found] = await db
    .select({ language: user.language })
    .from(user)
    .where(eq(user.id, userId));
  if (!found) throw new Error("This user is missing");
  return found.language;
}

/** For a guest or an own account. */
export async function setLanguage(
  db: Db,
  caller: Caller,
  language: string,
  siteLanguages: readonly string[],
): Promise<string> {
  const { id } = await currentCustomer(db, caller);
  if (!siteLanguages.includes(language))
    throw wrongField("language", `Choose from: ${siteLanguages.join(", ")}`);
  await db.update(user).set({ language }).where(eq(user.id, id));
  return language;
}
