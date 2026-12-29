import { graphql } from "../generated/index.ts";
import type {
  OrganizerConcertQuery,
  OrganizerConcertsQuery,
  OrganizerMusicEventList,
  ConcertChoicesQuery,
  OrganizerOrdersQuery,
  RefundRequestsQuery,
  ConcertCodesQuery,
  ConcertRefundsQuery,
} from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { accountToken } from "./session.ts";

// Everything here needs an account that works for the organiser. The backend checks that on
// every question (RFC-004, section 5), so nothing here does.

const list = graphql(`
  query OrganizerConcerts(
    $organizerId: ID!
    $list: OrganizerMusicEventList!
    $after: String
  ) {
    organizerMusicEvents(
      organizerId: $organizerId
      list: $list
      after: $after
    ) {
      musicEvents {
        id
        name
        eventStatus
        datePublished
        startDate
        priceCurrency
        location {
          name
          timeZone
        }
        offers {
          offerStatus
        }
        sales {
          capacity
          sold
          incomeInCents
        }
      }
      nextCursor
    }
  }
`);

const one = graphql(`
  query OrganizerConcert($id: ID!) {
    organizerMusicEvent(id: $id) {
      id
      name
      isListed
      version
      eventStatus
      datePublished
      isExample
      expires
      hasStarted
      doorTime
      startDate
      endDate
      priceCurrency
      location {
        id
        name
        addressLocality
        timeZone
      }
      organizer {
        id
        name
      }
      performer {
        id
        name
      }
      seatMap {
        id
      }
      offers {
        id
        name
        priceInCents
        customerPriceInCents
        validFrom
        validThrough
        offerStatus
        availability
        seatMapArea {
          id
          name
          kind
        }
        sales {
          capacity
          sold
          held
          left
        }
      }
      sales {
        capacity
        sold
        held
        left
        incomeInCents
      }
      isCancellable
      isPostponable
      isMovable
    }
  }
`);

const choices = graphql(`
  query ConcertChoices {
    places {
      id
      name
      addressLocality
      timeZone
      priceCurrency
      maximumAttendeeCapacity
      seatMap {
        id
        name
        area {
          id
          name
          capacity
        }
      }
    }
    musicGroups {
      id
      name
    }
    offerNames
  }
`);

const orders = graphql(`
  query OrganizerOrders($musicEventId: ID!, $after: String) {
    organizerOrders(musicEventId: $musicEventId, after: $after) {
      orders {
        id
        dateCreated
        orderStatus
        ticketCount
        validTicketCount
        totalInCents
        refundedInCents
        priceCurrency
        orderedItem {
          name
          orderQuantity
        }
      }
      nextCursor
    }
  }
`);

const requests = graphql(`
  query RefundRequests($organizerId: ID!, $after: String) {
    organizerRefundRequests(organizerId: $organizerId, after: $after) {
      refundRequests {
        request {
          id
          dateCreated
          reason
          amountInCents
          priceCurrency
          tickets {
            id
            seat {
              rowName
              seatNumber
            }
          }
        }
        order {
          id
          orderedItem {
            name
            tickets {
              id
            }
          }
        }
        musicEvent {
          name
          location {
            timeZone
          }
        }
      }
      nextCursor
    }
  }
`);

const codes = graphql(`
  query ConcertCodes($id: ID!) {
    organizerMusicEvent(id: $id) {
      discountCodes {
        id
        code
        kind
        value
        validThrough
        maximumUses
        uses
        discountStatus
      }
    }
  }
`);

const refunds = graphql(`
  query ConcertRefunds($musicEventId: ID!) {
    musicEventRefunds(musicEventId: $musicEventId) {
      waitingOrders
      openRefunds
      completeRefunds
      refundedInCents
      priceCurrency
    }
  }
`);

const sharing = graphql(`
  query ConcertSharing($id: ID!) {
    organizerMusicEvent(id: $id) {
      sharing {
        ticketLimit
        ticketsShared
        invitations {
          id
          label
          kind
          invitationStatus
          offerName
          ticketCount
          seats {
            rowName
            seatNumber
          }
          expires
        }
      }
    }
  }
`);

const team = graphql(`
  query Team($organizerId: ID!) {
    organizerTeam(organizerId: $organizerId) {
      members {
        id
        name
        roleName
        dateJoined
      }
      invitations {
        id
        label
        invitationStatus
        expires
      }
    }
  }
`);

const finance = graphql(`
  query Finance($organizerId: ID!, $after: String) {
    organizerFinance(organizerId: $organizerId) {
      balances {
        priceCurrency
        totalInCents
        readyInCents
      }
      payoutAccount {
        holderName
        maskedNumber
        usableFrom
      }
      payouts {
        id
        dateCreated
        payoutStatus
        amountInCents
        priceCurrency
      }
    }
    balanceEntries(organizerId: $organizerId, after: $after) {
      entries {
        id
        dateCreated
        kind
        amountInCents
        priceCurrency
        musicEvent {
          id
          name
        }
      }
      nextCursor
    }
  }
`);

export type ListedConcert =
  OrganizerConcertsQuery["organizerMusicEvents"]["musicEvents"][number];
export type OwnConcert = NonNullable<
  OrganizerConcertQuery["organizerMusicEvent"]
>;
export type ConcertChoices = ConcertChoicesQuery;
export type SoldOrder =
  OrganizerOrdersQuery["organizerOrders"]["orders"][number];
export type AskedRefund =
  RefundRequestsQuery["organizerRefundRequests"]["refundRequests"][number];
export type Code = NonNullable<
  NonNullable<ConcertCodesQuery["organizerMusicEvent"]>["discountCodes"]
>[number];
export type RefundProgress = NonNullable<
  ConcertRefundsQuery["musicEventRefunds"]
>;

const asAccount = async () => {
  const token = await accountToken();
  return token ? { token } : {};
};

const isId = /^con_[0-9a-f]{32}$/;

export const findConcerts = async (
  organizerId: string,
  which: OrganizerMusicEventList,
  after?: string,
) =>
  (
    await askBackend(
      list,
      { organizerId, list: which, ...(after && { after }) },
      await asAccount(),
    )
  ).organizerMusicEvents;

/** Null when there is no such concert, or it belongs to someone else. */
export async function findOwnConcert(id: string): Promise<OwnConcert | null> {
  if (!isId.test(id)) return null;
  const data = await askBackend(one, { id }, await asAccount());
  return data.organizerMusicEvent ?? null;
}

export const findChoices = (): Promise<ConcertChoices> =>
  askBackend(choices, {});

export const findOrders = async (musicEventId: string, after?: string) =>
  (
    await askBackend(
      orders,
      { musicEventId, ...(after && { after }) },
      await asAccount(),
    )
  ).organizerOrders;

export const findRefundRequests = async (organizerId: string, after?: string) =>
  (
    await askBackend(
      requests,
      { organizerId, ...(after && { after }) },
      await asAccount(),
    )
  ).organizerRefundRequests;

export const findCodes = async (id: string): Promise<Code[] | null> =>
  (await askBackend(codes, { id }, await asAccount())).organizerMusicEvent
    ?.discountCodes ?? null;

export const findRefunds = async (
  musicEventId: string,
): Promise<RefundProgress | null> =>
  (await askBackend(refunds, { musicEventId }, await asAccount()))
    .musicEventRefunds ?? null;

/** Null for who may not share these tickets, such as a demo account. */
export const findSharing = async (id: string) =>
  (await askBackend(sharing, { id }, await asAccount())).organizerMusicEvent
    ?.sharing ?? null;

/** Only for who may change the team: the backend refuses the others. */
export const findTeam = async (organizerId: string) =>
  (await askBackend(team, { organizerId }, await asAccount())).organizerTeam ??
  null;

/** Needs the permission Payout.view. */
export const findFinance = async (organizerId: string, after?: string) =>
  askBackend(
    finance,
    { organizerId, ...(after && { after }) },
    await asAccount(),
  );
