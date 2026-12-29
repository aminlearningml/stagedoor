import { createHash } from "node:crypto";
import { graphql } from "../generated/index.ts";
import type {
  LinkedTeamQuery,
  LinkedTicketsQuery,
  ShareTicketInput,
} from "../generated/graphql.ts";
import { askBackend, BackendRefused } from "./backend.ts";
import { linkCookie } from "./link-cookie.ts";
import { accountToken, asCustomerChange, ownAccountEmail } from "./session.ts";

// The links that give tickets or a place in a team (RFC-007, section 11). A code leaves the
// address at once, and our own scripts only see the code of a link that someone just made.

const linkedTickets = graphql(`
  query LinkedTickets($code: String!) {
    linkedTicketInvitation(code: $code) {
      musicEvent {
        id
        name
        eventStatus
        startDate
        location {
          name
          addressLocality
          timeZone
        }
      }
      offerName
      kind
      ticketCount
      seats {
        rowName
        seatNumber
      }
      totalInCents
      priceCurrency
      expires
    }
  }
`);

const takeTickets = graphql(`
  mutation AcceptTicketInvitation($input: AcceptTicketInvitationInput!) {
    acceptTicketInvitation(input: $input) {
      id
    }
  }
`);

const share = graphql(`
  mutation ShareTicket($input: ShareTicketInput!) {
    shareTicket(input: $input) {
      code
      invitation {
        id
      }
    }
  }
`);

const withdraw = graphql(`
  mutation WithdrawTicketInvitation($input: WithdrawTicketInvitationInput!) {
    withdrawTicketInvitation(input: $input) {
      id
    }
  }
`);

const linkedTeam = graphql(`
  query LinkedTeam($code: String!) {
    linkedTeamInvitation(code: $code) {
      organizerName
      roleName
      expires
    }
  }
`);

const joinTeam = graphql(`
  mutation AcceptTeamInvitation($input: AcceptTeamInvitationInput!) {
    acceptTeamInvitation(input: $input) {
      id
    }
  }
`);

export type LinkedTickets = NonNullable<
  LinkedTicketsQuery["linkedTicketInvitation"]
>;
export type LinkedTeam = NonNullable<LinkedTeamQuery["linkedTeamInvitation"]>;

/** Says which link a page shows, without giving its code. */
const markOf = (code: string): string =>
  createHash("sha256").update(code).digest("hex").slice(0, 16);

/** What a page with a link showed. It comes from the browser, so nothing trusts these types. */
interface ShownLink {
  mark?: unknown;
  /** Null for a guest. */
  accountEmail?: unknown;
}

/** A link that someone opened: its code stays in a cookie for the pages below this path. */
function openedLink<Found>(
  { name, path, page }: { name: string; path: string; page: string },
  look: (code: string) => Promise<Found | null>,
) {
  const cookie = linkCookie(name);
  return {
    /** Takes the code out of the address, and goes on to the page. */
    keep: (request: Request): Promise<Response> =>
      cookie.keep(request, { path, location: `${path}/${page}` }),

    /** What the link gives, or null when it doesn't work, whatever the reason. */
    look: async (): Promise<{ found: Found; mark: string } | null> => {
      const code = await cookie.read();
      const found = code ? await look(code) : null;
      return code && found ? { found, mark: markOf(code) } : null;
    },

    /**
     * Uses the link that the page showed, for who it showed it to. Another link or another account
     * may have come after it, in another tab or from another site: nobody must take or join what
     * they didn't see.
     */
    use: async <Answer>(
      { mark, accountEmail }: ShownLink,
      change: (code: string) => Promise<Answer>,
    ): Promise<Answer> => {
      const code = await cookie.read();
      if (!code) throw new BackendRefused("linkExpired");
      if (mark !== markOf(code)) throw new BackendRefused("otherLink");
      if (accountEmail !== (await ownAccountEmail()))
        throw new BackendRefused("otherSession");
      const answer = await change(code);
      await cookie.forget(path);
      return answer;
    },
  };
}

export const ticketsPath = "/tickets-for-you";
export const teamPath = "/join";

export const ticketsLink = openedLink(
  { name: "ticketsCode", path: ticketsPath, page: "ticket" },
  async (code) =>
    (await askBackend(linkedTickets, { code }, { isSecret: true }))
      .linkedTicketInvitation ?? null,
);

export const teamLink = openedLink(
  { name: "teamCode", path: teamPath, page: "team" },
  async (code) =>
    (await askBackend(linkedTeam, { code }, { isSecret: true }))
      .linkedTeamInvitation ?? null,
);

/** Gives the ID of the order that the tickets are in. */
export const acceptTickets = (
  link: ShownLink,
  email: string | undefined,
): Promise<string> =>
  ticketsLink.use(link, async (code) => {
    const input = { code, ...(email !== undefined && { email }) };
    const answer = await askBackend(
      takeTickets,
      { input },
      await asCustomerChange(),
    );
    return answer.acceptTicketInvitation.id;
  });

/** Gives the ID of the organiser. */
export const acceptTeam = (link: ShownLink): Promise<string> =>
  teamLink.use(link, async (code) => {
    const token = await accountToken();
    const answer = await askBackend(
      joinTeam,
      { input: { code } },
      { isChange: true, ...(token && { token }) },
    );
    return answer.acceptTeamInvitation.id;
  });

/** The code of the new link exists only in this answer. */
export async function shareTicket(
  input: ShareTicketInput,
): Promise<{ linkCode: string; linkId: string }> {
  const answer = await askBackend(share, { input }, await asCustomerChange());
  const { code, invitation } = answer.shareTicket;
  return { linkCode: code, linkId: invitation.id };
}

/** With the session of whoever shared it: a customer or an organiser. */
export const withdrawTicketLink = async (
  ticketInvitationId: string,
  sender: { token?: string; isChange: true },
): Promise<void> => {
  await askBackend(withdraw, { input: { ticketInvitationId } }, sender);
};
