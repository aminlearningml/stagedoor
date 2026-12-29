// The English words of every email (RFC-007, section 12). Another language has a file of its
// own with the same keys: the check of the types refuses one that misses a key.
export const en = {
  language: "en",
  /** For dates, times and amounts. */
  locale: "en-GB",

  demo: "This is a demo. The concert is made up, and no ticket was really sold.",
  openOrder: "Open your order",
  linkWarning:
    "Anyone with this link can see your tickets, so share it only with people you trust.",

  confirmationSubject: (concert: string) => `Your tickets for ${concert}`,
  tickets: (count: number) => `${count} ${count === 1 ? "ticket" : "tickets"}`,
  gotAsGift: (tickets: string) => `You got ${tickets} as a gift.`,
  youPaid: (amount: string, tickets: string) =>
    `You paid ${amount} for ${tickets}.`,
  enjoy: "Enjoy the concert.",
  doorsOpen: (time: string) => `Doors open at ${time}.`,
  cancelled: "cancelled",
  postponedToUnknown: "postponed to a date that isn't known yet",

  cancelledSubject: (concert: string) => `Cancelled: ${concert}`,
  isCancelled: (concert: string) => `${concert} is cancelled.`,
  moneyBack: (amount: string) =>
    `You get ${amount} back. You don't have to do anything.`,
  moneyComesBack: "Your money comes back. You don't have to do anything.",

  postponedSubject: (concert: string) => `Postponed: ${concert}`,
  isPostponed: (concert: string) =>
    `${concert} is postponed. There is no new date yet.`,
  stayValidOrReturn: "Your tickets stay valid. You can also return them.",
  stayValidOrMoneyBack:
    "Your tickets stay valid. You can also return them, and get your money back.",

  newDateSubject: (concert: string) => `New date: ${concert}`,
  newVenueSubject: (concert: string) => `New venue: ${concert}`,
  hasNewDate: (concert: string, date: string) =>
    `${concert} has a new date: ${date}.`,
  dateWas: (date: string) => `It was ${date}.`,
  hasNewVenue: (concert: string) => `${concert} has a new venue.`,
  noLongerAt: (place: string, previous: string) =>
    `It is now at ${place}, and no longer at ${previous}.`,
  theVenue: (place: string) => `The venue: ${place}.`,
  stayValid: "Your tickets stay valid.",
  returnBefore: (date: string) =>
    `Can't come? Return them before ${date}, and get your money back at once.`,

  refundSubject: (concert: string) => `Your refund: ${concert}`,
  seat: (ticketType: string, row: string, seat: number) =>
    `${ticketType}, row ${row}, seat ${seat}`,
  youReturned: "You returned:",
  moneyBackFor: (amount: string) => `You get ${amount} back for:`,
  organizerDeclined: "The organiser declined your request for:",
  stagedoorDeclined: "Stagedoor declined your request for:",
  why: (reason: string) => `Why: ${reason}`,

  sharedSubject: (concert: string) => `Your friend has the ticket: ${concert}`,
  friendHasTicket: (concert: string) =>
    `Your friend has your ticket for ${concert}.`,
  friendPaid: (amount: string) =>
    `They paid for it, so you get ${amount} back.`,
  giftReturned: (amount: string) =>
    `The ticket that you gave away was returned. You get ${amount} back.`,

  passwordSubject: "Set a new password",
  setPassword: (link: string) => `Set a new password: ${link}`,
  passwordNote:
    "It works for 30 minutes. If you didn't ask for this, do nothing.",
};

export type Texts = typeof en;
