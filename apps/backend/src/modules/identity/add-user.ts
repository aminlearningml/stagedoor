import { and, eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { hashPassword } from "./passwords.ts";
import type { DemoLogin } from "./roles.ts";
import {
  credential,
  organization,
  organizationRole,
  role,
  user,
} from "./tables.ts";

/** Adds someone who works for an organiser. Used by the demo data, and by tests. */
export async function addRegisteredUser(
  db: Db,
  login: DemoLogin & { organizerId: string; roleName: string },
): Promise<string> {
  const secretHash = await hashPassword(login.passphrase);
  return db.transaction(async (transaction) => {
    const [found] = await transaction
      .select({ id: role.id })
      .from(role)
      .where(and(eq(role.name, login.roleName), eq(role.kind, "organizer")));
    if (!found) throw new Error(`There is no role ${login.roleName}`);
    const [added] = await transaction
      .insert(user)
      .values({ kind: "registered", name: login.name, email: login.email })
      .returning({ id: user.id });
    const userId = added!.id;
    await transaction
      .insert(credential)
      .values({ userId, kind: "password", secretHash });
    await transaction.insert(organizationRole).values({
      userId,
      organizationId: login.organizerId,
      roleId: found.id,
      kind: "organizer",
    });
    return userId;
  });
}

/** The oldest organiser with this name. */
export async function findOrganizer(
  db: Db,
  name: string,
): Promise<string | undefined> {
  const [found] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(and(eq(organization.name, name), eq(organization.kind, "organizer")))
    .orderBy(organization.id)
    .limit(1);
  return found?.id;
}
