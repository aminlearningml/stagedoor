export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface DeliveredEmail extends Email {
  id: string;
  dateDelivered: string;
}

/** Every call throws when there is no definite answer. */
export interface EmailProvider {
  /** Returns when the email is accepted. An ID that it already has changes nothing. */
  send(id: string, email: Email): Promise<void>;
  /** The delivered emails among these IDs. Only our demo inbox can ask this. */
  findDelivered(ids: string[]): Promise<DeliveredEmail[]>;
}

export function connectEmailSimulator(
  url: string,
  { timeoutMs = 3000 } = {},
): EmailProvider {
  const ask = async (path: string, options: RequestInit = {}) => {
    const response = await fetch(new URL(path, url), {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok)
      throw new Error(`the email simulator answered ${response.status}`);
    return response.json();
  };

  return {
    async send(id, email) {
      await ask(`/emails/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(email),
      });
    },

    async findDelivered(ids) {
      if (ids.length === 0) return [];
      const search = new URLSearchParams(ids.map((id) => ["id", id]));
      const { emails } = (await ask(`/emails?${search.toString()}`)) as {
        emails: DeliveredEmail[];
      };
      return emails;
    },
  };
}
