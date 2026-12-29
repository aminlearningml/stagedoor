import { graphql } from "../generated/index.ts";
import type {
  AdminFeesQuery,
  AdminFindEmailQuery,
  AdminFindOrderQuery,
  AdminOrganisersQuery,
  AdminRefundsQuery,
  BlockOrganizerInput,
  BlockUserInput,
  DiscountKind,
  TypedDocumentString,
} from "../generated/graphql.ts";
import { askBackend, BackendRefused } from "./backend.ts";
import { accountToken } from "./session.ts";
import { shiftDay } from "./venue-time.ts";

// The pages of support and admin. The backend checks the permission of every question and every
// change, so nothing here does.

const organisers = graphql(`
  query AdminOrganisers($after: String) {
    platformOrganizers(first: 50, after: $after) {
      organizers {
        id
        name
        dateCreated
        isBlocked
      }
      nextCursor
    }
  }
`);

const refunds = graphql(`
  query AdminRefunds($after: String) {
    platformRefundRequests(after: $after) {
      refundRequests {
        request {
          id
          dateCreated
          reason
          amountInCents
          priceCurrency
          tickets {
            id
          }
        }
        order {
          customerEmail
          order {
            id
            musicEvent {
              name
              location {
                name
                timeZone
              }
            }
          }
        }
      }
      nextCursor
    }
  }
`);

const byEmail = graphql(`
  query AdminFindEmail($email: String!) {
    platformUser(email: $email) {
      id
      name
      email
      dateCreated
      isBlocked
      organizer {
        id
        name
      }
    }
  }
`);

const byOrder = graphql(`
  query AdminFindOrder($id: ID!) {
    platformOrder(id: $id) {
      customerEmail
      order {
        id
        orderStatus
        dateCreated
        total
        priceCurrency
        totalInCents
        musicEvent {
          name
        }
        orderedItem {
          name
          orderQuantity
          seats {
            rowName
            seatNumber
          }
        }
      }
      account {
        id
        name
        email
      }
    }
  }
`);

const fees = graphql(`
  query AdminFees {
    platformSettings {
      version
      languages
      feeBasisPoints
      currencyFees {
        priceCurrency
        feeInCents
      }
    }
    feePromotions {
      id
      name
      kind
      value
      priceCurrency
      validFrom
      validThrough
      dateEnded
    }
  }
`);

const income = graphql(`
  query AdminIncome {
    platformIncome {
      priceCurrency
      feesInCents
    }
  }
`);

const review = graphql(`
  mutation ReviewRefundRequest($input: ReviewRefundRequestInput!) {
    reviewRefundRequest(input: $input) {
      request {
        id
      }
    }
  }
`);
const blockAccount = graphql(`
  mutation BlockUser($input: BlockUserInput!) {
    blockUser(input: $input) {
      id
    }
  }
`);
const unblockAccount = graphql(`
  mutation UnblockUser($input: UnblockUserInput!) {
    unblockUser(input: $input) {
      id
    }
  }
`);
const blockOrganiser = graphql(`
  mutation BlockOrganizer($input: BlockOrganizerInput!) {
    blockOrganizer(input: $input) {
      id
    }
  }
`);
const unblockOrganiser = graphql(`
  mutation UnblockOrganizer($input: UnblockOrganizerInput!) {
    unblockOrganizer(input: $input) {
      id
    }
  }
`);
const changeSettings = graphql(`
  mutation ChangePlatformSettings($input: ChangePlatformSettingsInput!) {
    changePlatformSettings(input: $input) {
      version
    }
  }
`);
const startPromotion = graphql(`
  mutation StartFeePromotion($input: StartFeePromotionInput!) {
    startFeePromotion(input: $input) {
      id
    }
  }
`);
const endPromotion = graphql(`
  mutation EndFeePromotion($input: EndFeePromotionInput!) {
    endFeePromotion(input: $input) {
      id
    }
  }
`);

export type Organiser =
  AdminOrganisersQuery["platformOrganizers"]["organizers"][number];
export type LateRefund =
  AdminRefundsQuery["platformRefundRequests"]["refundRequests"][number];
export type FoundAccount = NonNullable<AdminFindEmailQuery["platformUser"]>;
export type FoundOrder = NonNullable<AdminFindOrderQuery["platformOrder"]>;
export type Fees = AdminFeesQuery;

const asAccount = async () => {
  const token = await accountToken();
  return token ? { token } : {};
};

export const findOrganisers = async (after?: string) =>
  (await askBackend(organisers, after ? { after } : {}, await asAccount()))
    .platformOrganizers;

/** The name for the menu, when we look at an organiser. The list of organisers is short. */
export async function findOrganizerName(organizerId: string): Promise<string> {
  let after: string | undefined;
  for (let page = 0; page < 5; page++) {
    const found = await findOrganisers(after);
    const one = found.organizers.find((each) => each.id === organizerId);
    if (one) return one.name;
    if (!found.nextCursor) break;
    after = found.nextCursor;
  }
  return "";
}

export const findLateRefunds = async (after?: string) =>
  (await askBackend(refunds, after ? { after } : {}, await asAccount()))
    .platformRefundRequests;

export const findFees = async (): Promise<Fees> =>
  askBackend(fees, {}, await asAccount());

export const findIncome = async () =>
  (await askBackend(income, {}, await asAccount())).platformIncome;

type Body = Record<string, unknown>;
const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/** "4,5" or "4.50" in hundredths. Anything else is refused at that field. */
function hundredths(value: unknown, field: string): number {
  const found = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(text(value));
  if (!found) throw new BackendRefused("invalidInput", field);
  return Number(found[1]) * 100 + Number((found[2] ?? "").padEnd(2, "0"));
}

const send = async () => ({ ...(await asAccount()), isChange: true as const });

const blocked =
  (query: TypedDocumentString<unknown, { input: BlockUserInput }>) =>
  async (body: Body): Promise<object> => {
    const input = { userId: text(body["id"]), reason: text(body["reason"]) };
    await askBackend(query, { input }, await send());
    return {};
  };
const organiserBlocked =
  (query: TypedDocumentString<unknown, { input: BlockOrganizerInput }>) =>
  async (body: Body): Promise<object> => {
    const input = {
      organizerId: text(body["id"]),
      reason: text(body["reason"]),
    };
    await askBackend(query, { input }, await send());
    return {};
  };

export const adminChanges: Record<string, (body: Body) => Promise<object>> = {
  find: async (body) => {
    const wanted = text(body["wanted"]);
    // In the body, so that an address doesn't end up in a log.
    const how = { ...(await asAccount()), isSecret: true };
    if (wanted.startsWith("ord_"))
      return {
        order: (await askBackend(byOrder, { id: wanted }, how)).platformOrder,
      };
    return {
      account: (await askBackend(byEmail, { email: wanted }, how)).platformUser,
    };
  },
  review: async (body) => {
    const isApproved = body["isApproved"] === true;
    const input = {
      refundRequestId: text(body["refundRequestId"]),
      isApproved,
      ...(!isApproved && { declineReason: text(body["reason"]) }),
    };
    await askBackend(review, { input }, await send());
    return {};
  },
  "block-user": blocked(blockAccount),
  "unblock-user": blocked(unblockAccount),
  "block-organizer": organiserBlocked(blockOrganiser),
  "unblock-organizer": organiserBlocked(unblockOrganiser),
  "change-fees": async (body) => {
    const amounts =
      typeof body["fees"] === "object" && body["fees"] !== null
        ? Object.entries(body["fees"])
        : [];
    const input = {
      version: Number(body["version"]),
      reason: text(body["reason"]),
      languages: Array.isArray(body["languages"])
        ? body["languages"].map(text)
        : [],
      // Hundredths of a percent.
      feeBasisPoints: hundredths(body["percentage"], "feeBasisPoints"),
      currencyFees: amounts.map(([priceCurrency, value], index) => ({
        priceCurrency,
        feeInCents: hundredths(value, `currencyFees.${index}.feeInCents`),
      })),
    };
    await askBackend(changeSettings, { input }, await send());
    return {};
  },
  "start-promotion": async (body) => {
    const kind: DiscountKind =
      body["kind"] === "amount" ? "amount" : "percentage";
    const day = (field: string) => {
      const value = text(body[field]);
      if (!/^\d{4}-\d\d-\d\d$/.test(value) || Number.isNaN(Date.parse(value)))
        throw new BackendRefused("invalidInput", field);
      return value;
    };
    // From the start of the first day to the end of the last one, in UTC.
    const input = {
      name: text(body["name"]),
      kind,
      value:
        kind === "amount"
          ? hundredths(body["value"], "value")
          : Number(text(body["value"])) || 0,
      ...(kind === "amount" && {
        priceCurrency: text(body["priceCurrency"]),
      }),
      validFrom: `${day("validFrom")}T00:00:00.000Z`,
      validThrough: `${shiftDay(day("validThrough"), 1)}T00:00:00.000Z`,
    };
    await askBackend(startPromotion, { input }, await send());
    return {};
  },
  "end-promotion": async (body) => {
    const input = { feePromotionId: text(body["id"]) };
    await askBackend(endPromotion, { input }, await send());
    return {};
  },
};
