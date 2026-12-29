import { graphql } from "../generated/index.ts";
import type { MessageQuery, MessagesQuery } from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { asCustomer, asGuest, isGuestHere } from "./session.ts";

// Never kept, as with orders: an email belongs to one visitor.

const list = graphql(`
  query Messages {
    messages {
      id
      subject
      dateReceived
    }
  }
`);

const one = graphql(`
  query Message($id: ID!) {
    message(id: $id) {
      id
      toRecipient
      subject
      html
      text
      dateReceived
    }
  }
`);

export type Email = NonNullable<MessageQuery["message"]>;

/** Asks for the guest of this browser, and for the account that is signed in, if there is one. */
const asBoth = async <Answer>(ask: (token: string) => Promise<Answer>) => [
  await asCustomer(ask),
  // The email for a new password comes only here, never in an account (RFC-005, section 6).
  (await isGuestHere()) ? null : await asGuest(ask),
];

export const findEmails = async (): Promise<MessagesQuery["messages"]> => {
  const answers = await asBoth((token) => askBackend(list, {}, { token }));
  return answers
    .flatMap((answer) => answer?.messages ?? [])
    .toSorted((a, b) => b.dateReceived.localeCompare(a.dateReceived));
};

/** Null when this visitor got no such email. */
export const findEmail = async (id: string): Promise<Email | null> => {
  const answers = await asBoth((token) => askBackend(one, { id }, { token }));
  return answers.find((answer) => answer?.message)?.message ?? null;
};
