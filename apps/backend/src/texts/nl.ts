// De Nederlandse woorden van elke e-mail (RFC-007, section 12).
import type { Texts } from "./en.ts";

export const nl: Texts = {
  language: "nl",
  locale: "nl-NL",

  demo: "Dit is een demo. Het concert is verzonnen en er is geen echt ticket verkocht.",
  openOrder: "Open je bestelling",
  linkWarning:
    "Iedereen met deze link kan je tickets zien. Deel hem alleen met mensen die je vertrouwt.",

  confirmationSubject: (concert) => `Je tickets voor ${concert}`,
  tickets: (count) => `${count} ${count === 1 ? "ticket" : "tickets"}`,
  gotAsGift: (tickets) => `Je hebt ${tickets} cadeau gekregen.`,
  youPaid: (amount, tickets) => `Je hebt ${amount} betaald voor ${tickets}.`,
  enjoy: "Veel plezier bij het concert.",
  doorsOpen: (time) => `De deuren gaan open om ${time}.`,
  cancelled: "geannuleerd",
  postponedToUnknown: "uitgesteld tot een datum die nog niet bekend is",

  cancelledSubject: (concert) => `Geannuleerd: ${concert}`,
  isCancelled: (concert) => `${concert} is geannuleerd.`,
  moneyBack: (amount) => `Je krijgt ${amount} terug. Je hoeft niets te doen.`,
  moneyComesBack: "Je krijgt je geld terug. Je hoeft niets te doen.",

  postponedSubject: (concert) => `Uitgesteld: ${concert}`,
  isPostponed: (concert) =>
    `${concert} is uitgesteld. Er is nog geen nieuwe datum.`,
  stayValidOrReturn: "Je tickets blijven geldig. Je kunt ze ook teruggeven.",
  stayValidOrMoneyBack:
    "Je tickets blijven geldig. Je kunt ze ook teruggeven en je geld terugkrijgen.",

  newDateSubject: (concert) => `Nieuwe datum: ${concert}`,
  newVenueSubject: (concert) => `Nieuwe locatie: ${concert}`,
  hasNewDate: (concert, date) => `${concert} heeft een nieuwe datum: ${date}.`,
  dateWas: (date) => `De oude datum was ${date}.`,
  hasNewVenue: (concert) => `${concert} heeft een nieuwe locatie.`,
  noLongerAt: (place, previous) =>
    `Het is nu in ${place}, en niet meer in ${previous}.`,
  theVenue: (place) => `De locatie: ${place}.`,
  stayValid: "Je tickets blijven geldig.",
  returnBefore: (date) =>
    `Kun je niet komen? Geef ze terug vóór ${date}, dan krijg je je geld meteen terug.`,

  refundSubject: (concert) => `Je terugbetaling: ${concert}`,
  seat: (ticketType, row, seat) => `${ticketType}, rij ${row}, stoel ${seat}`,
  youReturned: "Je hebt teruggegeven:",
  moneyBackFor: (amount) => `Je krijgt ${amount} terug voor:`,
  organizerDeclined: "De organisator heeft je verzoek afgewezen voor:",
  stagedoorDeclined: "Stagedoor heeft je verzoek afgewezen voor:",
  why: (reason) => `Reden: ${reason}`,

  sharedSubject: (concert: string) => `Je vriend heeft het ticket: ${concert}`,
  friendHasTicket: (concert: string) =>
    `Je vriend heeft je ticket voor ${concert}.`,
  friendPaid: (amount: string) =>
    `Het is betaald, dus je krijgt ${amount} terug.`,
  giftReturned: (amount: string) =>
    `Het ticket dat je cadeau gaf, is teruggegeven. Je krijgt ${amount} terug.`,

  passwordSubject: "Stel een nieuw wachtwoord in",
  setPassword: (link) => `Stel een nieuw wachtwoord in: ${link}`,
  passwordNote:
    "De link werkt 30 minuten. Heb je dit niet gevraagd? Doe dan niets.",
};
