// The database holds a plain UUID. Everything outside it sees a prefix of three letters
// first, such as con_0198c2f07b3e7cc398a5b0d1f2a3c4d5 (see docs/conventions.md).
import { Kind, parse } from "graphql";
import type { Resolvers } from "./generated/graphql.ts";

export const isUuid = (text: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text);

/** Three letters for each table, so that an ID says what it is without showing the table's name. */
const prefixes = {
  BalanceEntry: "bal",
  DiscountCode: "dis",
  FeePromotion: "pro",
  Payout: "out",
  LinkedOrder: "ord", // an order, as a link shows it
  Message: "msg", // email
  MusicEvent: "con", // concert
  MusicGroup: "art", // artist
  Offer: "typ", // ticket type
  OrganizerMember: "mem",
  Order: "ord",
  Organization: "org", // organiser
  OrganizerMusicEvent: "con", // a concert, as its organiser sees it
  OrganizerOffer: "typ", // a ticket type, as the organiser sees it
  OrganizerOrder: "ord",
  Payment: "pay",
  PlatformOrganizer: "org",
  PlatformUser: "usr",
  Place: "ven", // venue
  Refund: "rfd",
  RefundRequest: "req",
  Seat: "sea",
  SeatMap: "map",
  SeatMapArea: "are",
  TeamInvitation: "tin",
  Ticket: "tkt",
  TicketInvitation: "inv",
  User: "usr", // an account
} as const;
type Table = keyof typeof prefixes;

const isTable = (name: string): name is Table => Object.hasOwn(prefixes, name);
const prefix = (table: Table): string => `${prefixes[table]}_`;

/** The readable ID of a row, for an answer, a log line or another program. */
export const writeId = (table: Table, uuid: string): string =>
  prefix(table) + uuid.replaceAll("-", "");

/** The UUID in a readable ID. Undefined when it isn't an ID of this table. */
export function readId(table: Table, id: string): string | undefined {
  if (!id.startsWith(prefix(table))) return undefined;
  const parts =
    /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/.exec(
      id.slice(prefix(table).length),
    );
  return parts?.slice(1).join("-");
}

/**
 * Makes the `id` of every type in the contract readable, so a new type can't forget it:
 * without a prefix for it, the backend doesn't start.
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
    if (!type.fields?.some((field) => field.name.value === "id")) continue;
    if (!isTable(name))
      throw new Error(`The IDs of ${name} have no prefix yet`);
    all[name] = {
      ...(all[name] as object | undefined),
      id: (row: { id: string }) => writeId(name, row.id),
    };
  }
  return all;
}
