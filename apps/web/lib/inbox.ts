import { graphql } from "../generated/index.ts";
import type { MessageQuery, MessagesQuery } from "../generated/graphql.ts";
import { askBackend } from "./backend.ts";
import { asVisitor } from "./session.ts";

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

export const findEmails = async (): Promise<MessagesQuery["messages"]> =>
  (await asVisitor((token) => askBackend(list, {}, { token })))?.messages ?? [];

/** Null when this visitor got no such email. */
export const findEmail = async (id: string): Promise<Email | null> =>
  (await asVisitor((token) => askBackend(one, { id }, { token })))?.message ??
  null;
