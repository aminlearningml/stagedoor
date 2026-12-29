import { graphql } from "../generated/index.ts";
import type { DiscountKind, MusicEventInput } from "../generated/graphql.ts";
import { askBackend, BackendRefused } from "./backend.ts";
import { withdrawTicketLink } from "./links.ts";
import { accountToken } from "./session.ts";
import { shiftDay, venueMoment } from "./venue-time.ts";
import { findChoices } from "./organizer.ts";

// The changes of the organiser pages. The browser sends what someone typed, and this turns it
// into what the backend wants. The backend checks every value and every permission.

const create = graphql(`
  mutation CreateMusicEvent($input: CreateMusicEventInput!) {
    createMusicEvent(input: $input) {
      id
    }
  }
`);
const update = graphql(`
  mutation UpdateMusicEvent($input: UpdateMusicEventInput!) {
    updateMusicEvent(input: $input) {
      id
    }
  }
`);
const remove = graphql(`
  mutation DeleteMusicEvent($input: DeleteMusicEventInput!) {
    deleteMusicEvent(input: $input)
  }
`);
const publish = graphql(`
  mutation PublishMusicEvent($input: PublishMusicEventInput!) {
    publishMusicEvent(input: $input) {
      id
    }
  }
`);
const pause = graphql(`
  mutation PauseOffer($input: PauseOfferInput!) {
    pauseOffer(input: $input) {
      id
    }
  }
`);
const resume = graphql(`
  mutation ResumeOffer($input: ResumeOfferInput!) {
    resumeOffer(input: $input) {
      id
    }
  }
`);
const cancel = graphql(`
  mutation CancelMusicEvent($input: CancelMusicEventInput!) {
    cancelMusicEvent(input: $input) {
      id
    }
  }
`);
const postpone = graphql(`
  mutation PostponeMusicEvent($input: PostponeMusicEventInput!) {
    postponeMusicEvent(input: $input) {
      id
    }
  }
`);
const move = graphql(`
  mutation MoveMusicEvent($input: MoveMusicEventInput!) {
    moveMusicEvent(input: $input) {
      id
    }
  }
`);
const accept = graphql(`
  mutation AcceptRefundRequest($input: AcceptRefundRequestInput!) {
    acceptRefundRequest(input: $input) {
      request {
        id
      }
    }
  }
`);
const decline = graphql(`
  mutation DeclineRefundRequest($input: DeclineRefundRequestInput!) {
    declineRefundRequest(input: $input) {
      request {
        id
      }
    }
  }
`);
const createCode = graphql(`
  mutation CreateDiscountCode($input: CreateDiscountCodeInput!) {
    createDiscountCode(input: $input) {
      id
    }
  }
`);
const pauseCode = graphql(`
  mutation PauseDiscountCode($input: PauseDiscountCodeInput!) {
    pauseDiscountCode(input: $input) {
      id
    }
  }
`);
const resumeCode = graphql(`
  mutation ResumeDiscountCode($input: ResumeDiscountCodeInput!) {
    resumeDiscountCode(input: $input) {
      id
    }
  }
`);

const setLimit = graphql(`
  mutation SetSharedTicketLimit($input: SetSharedTicketLimitInput!) {
    setSharedTicketLimit(input: $input) {
      id
    }
  }
`);
const shareOffer = graphql(`
  mutation ShareOffer($input: ShareOfferInput!) {
    shareOffer(input: $input) {
      code
      invitation {
        id
      }
    }
  }
`);
const invite = graphql(`
  mutation CreateTeamInvitation($input: CreateTeamInvitationInput!) {
    createTeamInvitation(input: $input) {
      code
      invitation {
        id
      }
    }
  }
`);
const withdrawInvitation = graphql(`
  mutation WithdrawTeamInvitation($input: WithdrawTeamInvitationInput!) {
    withdrawTeamInvitation(input: $input) {
      id
    }
  }
`);
const removeMember = graphql(`
  mutation RemoveMember($input: RemoveMemberInput!) {
    removeMember(input: $input) {
      members {
        id
      }
    }
  }
`);
const leave = graphql(`
  mutation LeaveOrganizer($input: LeaveOrganizerInput!) {
    leaveOrganizer(input: $input)
  }
`);
const setAccount = graphql(`
  mutation SetPayoutAccount($input: SetPayoutAccountInput!) {
    setPayoutAccount(input: $input) {
      maskedNumber
    }
  }
`);

/** What the form of a concert holds: everything as someone typed it. */
export interface TypedConcert {
  name: string;
  performerIds: string[];
  placeId: string;
  /** Empty for no numbered seats. */
  seatMapId: string;
  date: string;
  doors: string;
  start: string;
  end: string;
  capacity: string;
  offers: TypedOffer[];
}

export interface TypedOffer {
  name: string;
  price: string;
  /** Empty: no limit of its own. */
  capacity: string;
  seatMapAreaId: string;
  /** As a date and time field has it. Empty: at once. */
  from: string;
  /** Empty: until the concert starts. */
  through: string;
}

type Body = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/** A whole number, or 0, which the backend refuses with the name of the field. */
const count = (value: unknown): number =>
  /^\d{1,9}$/.test(text(value)) ? Number(text(value)) : 0;

/** "34.50" or "34,50" in cents, or 0. */
export const cents = (value: unknown): number =>
  /^\d{1,7}([.,]\d{1,2})?$/.test(text(value))
    ? Math.round(Number(text(value).replace(",", ".")) * 100)
    : 0;

const wrong = (field: string) => new BackendRefused("invalidInput", field);

/** The moments of a concert, from one date and the times of its venue. */
function moments(typed: Body, timeZone: string) {
  const date = text(typed["date"]);
  const start = text(typed["start"]);
  const at = (day: string, time: string, field: string): string => {
    const moment = venueMoment(`${day}T${time}`, timeZone);
    if (!moment) throw wrong(field);
    return moment;
  };
  const startDate = at(date, start, "startDate");
  const doors = text(typed["doors"]);
  const end = text(typed["end"]);
  return {
    startDate,
    // Doors "after" the start opened the evening before, and an end "before" it is the next day.
    doorTime: doors
      ? at(doors > start ? shiftDay(date, -1) : date, doors, "doorTime")
      : null,
    endDate: end
      ? at(end <= start ? shiftDay(date, 1) : date, end, "endDate")
      : null,
  };
}

async function venueOf(placeId: string) {
  const { places } = await findChoices();
  const place = places.find((one) => one.id === placeId);
  if (!place) throw wrong("placeId");
  return place;
}

async function concertInput(typed: Body): Promise<MusicEventInput> {
  const place = await venueOf(text(typed["placeId"]));
  const map = place.seatMap.find((one) => one.id === typed["seatMapId"]);
  const capacity = count(typed["capacity"]);
  const offers = Array.isArray(typed["offers"])
    ? (typed["offers"] as Body[])
    : [];
  const moment = (value: unknown, field: string): string => {
    const found = venueMoment(text(value), place.timeZone);
    if (!found) throw wrong(field);
    return found;
  };
  return {
    name: text(typed["name"]) || null,
    performerIds: Array.isArray(typed["performerIds"])
      ? typed["performerIds"].map(text).filter(Boolean)
      : [],
    placeId: place.id,
    seatMapId: map?.id ?? null,
    ...moments(typed, place.timeZone),
    capacity: map ? null : capacity,
    offers: offers.map((offer, index) => {
      const area = map?.area.find((one) => one.id === offer["seatMapAreaId"]);
      return {
        name: text(offer["name"]),
        priceInCents: cents(offer["price"]),
        capacity: text(offer["capacity"])
          ? count(offer["capacity"])
          : (area?.capacity ?? capacity),
        seatMapAreaId: area?.id ?? null,
        validFrom: text(offer["from"])
          ? moment(offer["from"], `offers.${index}.validFrom`)
          : new Date().toISOString(),
        validThrough: text(offer["through"])
          ? moment(offer["through"], `offers.${index}.validThrough`)
          : null,
      };
    }),
  };
}

const send = async () => {
  const token = await accountToken();
  return { isChange: true as const, ...(token && { token }) };
};

/** Each change by the name in its address. It gives back what the page needs to know. */
export const organizerChanges: Record<string, (body: Body) => Promise<object>> =
  {
    save: async (body) => {
      const musicEvent = await concertInput((body["concert"] ?? {}) as Body);
      const musicEventId = text(body["musicEventId"]);
      if (musicEventId) {
        await askBackend(
          update,
          {
            input: {
              musicEventId,
              version: Number(body["version"]),
              musicEvent,
            },
          },
          await send(),
        );
        return { musicEventId };
      }
      const answer = await askBackend(
        create,
        { input: { organizerId: text(body["organizerId"]), musicEvent } },
        await send(),
      );
      return { musicEventId: answer.createMusicEvent.id };
    },
    delete: async (body) => {
      await askBackend(remove, { input: versioned(body) }, await send());
      return {};
    },
    publish: async (body) => {
      await askBackend(publish, { input: versioned(body) }, await send());
      return {};
    },
    cancel: async (body) => {
      await askBackend(cancel, { input: versioned(body) }, await send());
      return {};
    },
    postpone: async (body) => {
      await askBackend(postpone, { input: versioned(body) }, await send());
      return {};
    },
    move: async (body) => {
      const place = await venueOf(text(body["placeId"]));
      await askBackend(
        move,
        {
          input: {
            ...versioned(body),
            placeId: place.id,
            ...moments(body, place.timeZone),
          },
        },
        await send(),
      );
      return {};
    },
    pause: async (body) => {
      const offerId = text(body["offerId"]);
      await askBackend(pause, { input: { offerId } }, await send());
      return {};
    },
    resume: async (body) => {
      const offerId = text(body["offerId"]);
      await askBackend(resume, { input: { offerId } }, await send());
      return {};
    },
    accept: async (body) => {
      const refundRequestId = text(body["refundRequestId"]);
      await askBackend(accept, { input: { refundRequestId } }, await send());
      return {};
    },
    decline: async (body) => {
      const input = {
        refundRequestId: text(body["refundRequestId"]),
        reason: text(body["reason"]),
      };
      await askBackend(decline, { input }, await send());
      return {};
    },
    "create-code": async (body) => {
      const kind: DiscountKind =
        body["kind"] === "amount" ? "amount" : "percentage";
      const until = text(body["until"]);
      // The code works to the end of that day at the venue.
      const validThrough = until
        ? venueMoment(`${until}T23:59`, text(body["timeZone"]) || "UTC")
        : null;
      await askBackend(
        createCode,
        {
          input: {
            musicEventId: text(body["musicEventId"]),
            code: text(body["code"]).toUpperCase(),
            kind,
            value:
              kind === "amount" ? cents(body["value"]) : count(body["value"]),
            validFrom: new Date().toISOString(),
            validThrough,
            maximumUses: count(body["maximumUses"]),
          },
        },
        await send(),
      );
      return {};
    },
    "pause-code": async (body) => {
      const discountCodeId = text(body["discountCodeId"]);
      await askBackend(pauseCode, { input: { discountCodeId } }, await send());
      return {};
    },
    "resume-code": async (body) => {
      const discountCodeId = text(body["discountCodeId"]);
      await askBackend(resumeCode, { input: { discountCodeId } }, await send());
      return {};
    },
    "set-limit": async (body) => {
      // An empty field is no 0: that would close the sharing by accident.
      if (!/^\d{1,3}$/.test(text(body["ticketLimit"])))
        throw wrong("ticketLimit");
      const input = {
        musicEventId: text(body["musicEventId"]),
        ticketLimit: count(body["ticketLimit"]),
      };
      await askBackend(setLimit, { input }, await send());
      return {};
    },
    share: async (body) => {
      const seatIds = Array.isArray(body["seatIds"])
        ? body["seatIds"].map(text)
        : [];
      const { shareOffer: made } = await askBackend(
        shareOffer,
        {
          input: {
            offerId: text(body["offerId"]),
            kind: body["kind"] === "gift" ? "gift" : "paid",
            label: text(body["label"]),
            ticketCount: count(body["ticketCount"]),
            ...(seatIds.length > 0 && { seatIds }),
          },
        },
        await send(),
      );
      return { linkCode: made.code, linkId: made.invitation.id };
    },
    "withdraw-link": async (body) => {
      await withdrawTicketLink(text(body["ticketInvitationId"]), await send());
      return {};
    },
    invite: async (body) => {
      const input = {
        organizerId: text(body["organizerId"]),
        label: text(body["label"]),
      };
      const { createTeamInvitation: made } = await askBackend(
        invite,
        { input },
        await send(),
      );
      return { linkCode: made.code, linkId: made.invitation.id };
    },
    "withdraw-invitation": async (body) => {
      const teamInvitationId = text(body["teamInvitationId"]);
      await askBackend(
        withdrawInvitation,
        { input: { teamInvitationId } },
        await send(),
      );
      return {};
    },
    "remove-member": async (body) => {
      const input = {
        organizerId: text(body["organizerId"]),
        memberId: text(body["memberId"]),
      };
      await askBackend(removeMember, { input }, await send());
      return {};
    },
    leave: async (body) => {
      const organizerId = text(body["organizerId"]);
      await askBackend(leave, { input: { organizerId } }, await send());
      return {};
    },
    "payout-account": async (body) => {
      const input = {
        organizerId: text(body["organizerId"]),
        holderName: text(body["holderName"]),
        accountNumber: text(body["accountNumber"]).toUpperCase(),
      };
      await askBackend(setAccount, { input }, await send());
      return {};
    },
  };

const versioned = (body: Body) => ({
  musicEventId: text(body["musicEventId"]),
  version: Number(body["version"]),
});
