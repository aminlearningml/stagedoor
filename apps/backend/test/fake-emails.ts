import type { DeliveredEmail, EmailProvider } from "../src/email-simulator.ts";

/** An email provider in memory, whose failures a test can choose. It sends no reports. */
export function fakeEmails() {
  const accepted = new Map<string, DeliveredEmail>();
  const fake = {
    accepted,
    /** How often it was asked to send each ID. */
    asked: new Map<string, number>(),
    /** Nothing reaches it, and nothing comes back. */
    isDown: false,
    /** It accepts an email, but we never hear it. */
    losesAnswers: false,
    /** Runs before an email is accepted. */
    beforeAnswer: async () => {},
  };
  const provider: EmailProvider = {
    async send(id, email) {
      fake.asked.set(id, (fake.asked.get(id) ?? 0) + 1);
      if (fake.isDown) throw new Error("the provider is down");
      if (!accepted.has(id))
        accepted.set(id, {
          id,
          ...email,
          dateDelivered: new Date().toISOString(),
        });
      await fake.beforeAnswer();
      if (fake.losesAnswers) throw new Error("the answer is lost");
    },
    async findDelivered(ids) {
      if (fake.isDown) throw new Error("the provider is down");
      return ids.flatMap((id) => {
        const email = accepted.get(id);
        return email && !email.to.startsWith("bounce@") ? [email] : [];
      });
    },
  };
  return Object.assign(fake, provider);
}
