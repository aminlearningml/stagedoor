// The database holds a plain UUID. Everything outside it sees the name of the table first,
// such as musicEvent_0198c2f07b3e7cc398a5b0d1f2a3c4d5 (see docs/conventions.md).
import { Kind, parse } from "graphql";
import type { Resolvers } from "./generated/graphql.ts";

export const isUuid = (text: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text);

const prefix = (table: string): string =>
  `${table.charAt(0).toLowerCase()}${table.slice(1)}_`;

/** The readable ID of a row, for an answer, a log line or another program. */
export const writeId = (table: string, uuid: string): string =>
  prefix(table) + uuid.replaceAll("-", "");

/** The UUID in a readable ID. Undefined when it isn't an ID of this table. */
export function readId(table: string, id: string): string | undefined {
  if (!id.startsWith(prefix(table))) return undefined;
  const parts =
    /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/.exec(
      id.slice(prefix(table).length),
    );
  return parts?.slice(1).join("-");
}

/**
 * Makes the `id` of every type in the contract readable, so a new type can't forget it.
 * A field that refers to another row still needs writeId, and an ID that comes in needs readId.
 */
export function withReadableIds(
  contract: string,
  resolvers: Resolvers,
): Resolvers {
  const all: Record<string, unknown> = { ...resolvers };
  for (const type of parse(contract).definitions) {
    if (type.kind !== Kind.OBJECT_TYPE_DEFINITION) continue;
    const name = type.name.value;
    if (type.fields?.some((field) => field.name.value === "id"))
      all[name] = {
        ...(all[name] as object | undefined),
        id: (row: { id: string }) => writeId(name, row.id),
      };
  }
  return all;
}
