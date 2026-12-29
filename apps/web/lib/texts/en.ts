import { productName } from "../product.ts";

const tickets = (count: number): string =>
  `${count} ${count === 1 ? "ticket" : "tickets"}`;

// The English words of every screen. Another language has a file of its own with the same keys:
// the check of the types refuses one that misses a key (RFC-007, section 12).
export const en = {
  /** For dates, times and amounts. */
  locale: "en-GB",

  productName,

  demoBand:
    "This is a demo website for learning. The concerts are made up, and no tickets are really sold.",
  aboutSite: "About this website",
  tickets,

  nav: {
    label: "Yours",
    more: "More",
    myTickets: "My tickets",
    inbox: "Demo inbox",
    sell: "Sell tickets",
    signIn: "Sign in",
    account: "My account",
    allConcerts: "All concerts",
  },

  common: {
    notFound: "Not found",
    noPage: "We can't find this page.",
    noAnswer: "We didn't get an answer. Try again.",
    failed: "That didn't work. Reload the page and try again.",
    email: "Email address",
    madeUpEmail: "Made-up email address",
    emailHint:
      "Use 1 to 64 letters, digits, dots, dashes, plus signs or underscores.",
    needsScript: "Turn on JavaScript to use this page.",
    localTime: (city: string) => `${city} time`,
  },

  concerts: {
    title: "Find a concert",
    searchTitle: (search: string) => `Search: ${search}`,
    searchLabel: "Name, artist, venue or city",
    search: "Search",
    later: "Later concerts",
    tooLong: "That search is too long. Try fewer words.",
    unreadable: "We can't read this address.",
    unavailable: "We can't show the concerts right now. Try again in a minute.",
    nothingFound: (search: string) =>
      `No concerts found for '${search}'. Check the spelling, or search for a city.`,
    noMore: "There are no more concerts.",
    from: (price: string) => `From ${price}`,
    newDateToCome: "New date to come",
  },

  concert: {
    title: "Concert",
    notFound: "We can't find this concert.",
    date: "Date",
    doors: "Doors open",
    starts: "Starts",
    ends: "Ends",
    whoPlays: "Who plays",
    venue: "Venue",
    address: "Address",
    organizer: "Organiser",
    cancelled: "Cancelled",
    postponed: "Postponed",
    postponedLong: "Postponed. The new date isn't known yet.",
    over: "This concert has started or is over.",
    newDate: "New date",
    movedFrom: (day: string) => `Moved from ${day}`,
    movedFromVenue: (venue: string) => `Moved from ${venue}`,
    saleEnded: "Sale ended",
    onSaleFrom: (day: string) => `On sale from ${day}`,
    soldOut: "Sold out",
    salePaused: "Sale paused",
    fewLeft: "Few left",
  },

  choose: {
    title: "Choose tickets",
    withFee: (fee: string) => `with ${fee} fee`,
    numberedSeats: "Numbered seats",
    chooseSeats: "Choose seats",
    changeSeats: "Change seats",
    howMany: (ticketType: string) => `Number of tickets: ${ticketType}`,
    upTo: (most: number) => `Choose up to ${most} tickets.`,
    code: "Discount code",
    useCode: "Use code",
    removeCode: "Remove code",
    codeWorks: (code: string) => `${code} works. The prices are lower now.`,
    codeNotValid: "This code doesn't work for this concert now.",
    hold: "Hold tickets",
    holdThese: (count: number, price: string) =>
      `Hold ${tickets(count)}, ${price}`,
    needsScript: "Turn on JavaScript to hold tickets.",
    toOrder: "Go to your order",
    refused: {
      soldOut: "Not enough tickets left. Choose fewer, or another type.",
      seatTaken:
        "Someone else just took one of these seats. Choose your seats again.",
      notForSale: "These tickets aren't on sale any more.",
      notFound: "These tickets aren't on sale any more.",
      alreadyHolding: "You already hold tickets for this concert.",
      codeNotValid:
        "The discount code doesn't work any more. Remove it, and hold the tickets again.",
      noAnswer:
        "We didn't get an answer. Press the button again. You won't hold them twice.",
      other: "We couldn't hold these tickets. Reload the page and try again.",
    },
  },

  seats: {
    title: "Choose your seats",
    back: "Back to the concert",
    part: "Part of the hall",
    show: "Show",
    stage: "Stage",
    plan: "Seats",
    planHint:
      "Move sideways to see every seat. With a keyboard, use the arrow keys.",
    free: "Free",
    chosen: "Chosen",
    taken: "Taken",
    wheelchair: "Room for a wheelchair",
    row: (row: string) => `Row ${row}`,
    seat: (row: string, seat: number) => `Row ${row}, seat ${seat}`,
    /** Such as "Row B, seats 11 and 12". */
    seatsInRow: (row: string, seats: number[]) =>
      seats.length === 1
        ? `Row ${row}, seat ${seats[0]}`
        : `Row ${row}, seats ${seats.slice(0, -1).join(", ")} and ${seats.at(-1)}`,
    none: "You haven't chosen a seat yet.",
    noneForSale: "There are no numbered seats for sale for this concert now.",
    note: "Nobody else can take your seats after you hold them.",
  },

  order: {
    title: "Your order",
    notFound:
      "We can't find this order. Open it in the browser you ordered with, within 7 days, or with the link in your email.",
    notFoundAccount:
      "We can't find this order in your account. If you placed it before you signed in, sign out to see it.",
    unavailable: "We can't show your order right now. Try again in a minute.",
    heldUntil: "Your tickets are held until",
    payToKeep: "Pay to keep them.",
    late: "Your time is up. These tickets can go back on sale at any moment.",
    declined:
      "Your payment didn't go through. You haven't been charged. Try again.",
    checking:
      "We're checking your payment. You won't be charged twice. This takes about two minutes at most, and this page updates itself.",
    stillChecking: "We're still checking your payment.",
    enjoy: "These tickets are yours. Enjoy the concert.",
    letGo: "You let these tickets go.",
    returned: "You returned all these tickets.",
    concertCancelled:
      "This concert is cancelled. Your money comes back by itself.",
    concertGone:
      "This concert is cancelled, and this order has no tickets. You don't have to do anything.",
    tooLate: "Your payment came too late. You get the full amount back.",
    backOnSale:
      "Your tickets are back on sale, because they weren't paid in time.",
    maybeCharged:
      "We're still checking your payment. If you were charged, you get the full amount back.",
    toConcert: "Go to the concert",
    needsScript: "Turn on JavaScript to pay, or to let these tickets go.",
    onlyLook:
      "You opened this order with the link from the email. Here you can only look at it.",
    linkDead:
      "This link doesn't work any more. Open your order in the browser you ordered with, or use the newest email.",
    labels: {
      paymentDue: "Held, not paid yet",
      paid: "Paid",
      expired: "Expired",
      cancelled: "Let go",
      checking: "Checking your payment",
      returned: "Returned",
      concertCancelled: "Concert cancelled",
    },
    ticketsLabel: "Your tickets",
    position: (position: number, count: number) => `${position} of ${count}`,
    ticketReturned: "Returned",
    ticketShared: "Someone else has it",
    ticketAsked: "Asked back",
    payment: "Payment",
    discount: "Discount",
    fee: "Fee",
    total: "Total",
    refundOf: (amount: string) => `Refund of ${amount}`,
    sentBack: "Sent back",
    onItsWay: "On its way",
  },

  /** What changed about the concert after someone bought tickets (RFC-006). */
  change: {
    postponed:
      "This concert is postponed. There is no new date yet. Your tickets stay valid, and you can also return them and get everything back.",
    rescheduled: (from: string | undefined, to: string) =>
      from
        ? `This concert moved from ${from} to ${to}. Your tickets stay valid.`
        : `This concert has a new date: ${to}. Your tickets stay valid.`,
    placeChanged: (from: string | undefined, to: string) =>
      from
        ? `This concert moved from ${from} to ${to}. Your tickets stay valid.`
        : `This concert is now at ${to}. Your tickets stay valid.`,
    returnBefore: (moment: string) =>
      `Can't come? Return them before ${moment}, and get everything back at once.`,
  },

  pay: {
    title: "Pay",
    emailTips:
      "Try bounce@example.com for an email that can't be delivered, or slow@example.com for one that takes a minute.",
    goesTo: "The confirmation goes to",
    outcome: "No real money moves. What should this payment do?",
    succeed: "It succeeds",
    decline: "It is declined",
    loseAnswer: "It succeeds, but its answer gets lost",
    pay: (total: string) => `Pay ${total}`,
    paying: (total: string) => `Paying ${total}`,
    letGo: "Let these tickets go",
    noAnswer: "We didn't get an answer. Try again. You won't be charged twice.",
    failed: "We couldn't start this payment. Reload the page and try again.",
  },

  confirmation: {
    label: "Your confirmation",
    delivered: "Your confirmation is in the demo inbox.",
    openInbox: "Open the demo inbox",
    sending: (address: string) =>
      `We're sending your confirmation to ${address}.`,
    gaveUp:
      "We couldn't deliver your confirmation. You can always find your tickets here.",
    failed: "We couldn't send your confirmation. Send it again.",
    bounced: (address: string) =>
      `We couldn't deliver your confirmation to ${address}. Correct the address and send it again.`,
    bouncedAccount: (address: string) =>
      `We couldn't deliver your confirmation to ${address}. Send it again.`,
    needsScript: "Turn on JavaScript to send it again.",
    again: "Send the confirmation again",
    send: "Send again",
    busy: "Sending",
  },

  orders: {
    unavailable: "We can't show your tickets right now. Try again in a minute.",
    noMore: "There are no more orders.",
    noneGuest:
      "You have no tickets. We show them for 7 days, in the browser you ordered with. With an account you keep them.",
    noneAccount: "You have no tickets in this account yet.",
    older: "Older orders",
    paid: (count: number) => `${tickets(count)} paid`,
    held: (count: number) => `${tickets(count)} held`,
  },

  refund: {
    title: "Return tickets",
    returnOne: "Return",
    returnTickets: "Return tickets",
    which: "Which tickets do you want to return?",
    ticket: (name: string, position: number) => `${name}, ticket ${position}`,
    why: "Why?",
    reasons: {
      ill: "I'm ill",
      cannotAttend: "I can't come",
      other: "Something else",
    },
    youGet: (amount: string) => `You get ${amount} back`,
    chooseFirst: "Choose the tickets first.",
    feeStays: (fee: string) =>
      `The fee of ${fee} stays with ${productName}. The organiser must accept.`,
    noFee: "The organiser must accept.",
    late: `Within 7 days before the start, ${productName} checks it too.`,
    atOnce: "Nobody has to accept it. Your money goes back at once.",
    free: "These tickets were free, so there is no money to give back.",
    replaces:
      "You asked already, and that request still waits. This new one takes its place.",
    ask: (amount: string) => `Ask for ${amount} back`,
    giveBack: (count: number) => `Return ${tickets(count)}`,
    keep: "Keep my tickets",
    nothing: "There is nothing to return in this order now.",
    requests: "Your requests",
    request: (count: number, amount: string) =>
      `${tickets(count)}, ${amount} back`,
    open: "The organiser decides",
    openNote: (organizer: string) =>
      `${organizer} decides first. Until then your tickets stay valid.`,
    inReview: `${productName} checks it`,
    inReviewNote: `The organiser said yes. ${productName} checks it too, because the concert is soon.`,
    approved: "Accepted",
    declined: "Declined",
    withdrawn: "Taken back",
    takeBack: "Take back the request",
    refused: {
      requestLimit: "You can't ask again for this order.",
      ticketShared: "A friend is paying for one of these tickets now.",
      concertStarted: "This concert has started, so you can't return tickets.",
      concertCancelled:
        "This concert is cancelled. Your money comes back by itself.",
      orderClosed: "This order has no tickets to return.",
      requestClosed: "This request has an answer already.",
      invalidInput: "Choose the tickets again.",
    },
  },

  account: {
    signInTitle: "Sign in",
    signInToContinue: "Sign in to continue.",
    passwordChanged: "Your new password is saved. Sign in with it.",
    passwordLabel: "Password",
    signIn: "Sign in",
    createLink: "Create an account",
    forgotLink: "Forgot your password?",
    haveAccount: "I have an account",
    demoTitle: "Or use a demo account",
    demoNote:
      "Everyone can use these. They show the side of an organiser, and can't buy tickets.",
    demoAction: "Use",
    demoLabel: (name: string) => `Use the account of ${name}`,
    roles: {
      owner: "Owner",
      eventManager: "Event manager",
      support: "Support",
      admin: "Admin",
    } as Record<string, string>,
    signUpTitle: "Create an account",
    name: "Name",
    passwordHint: "At least 15 characters.",
    addOrders: (count: string) =>
      `Put ${count} from this browser in my account`,
    myOrders: (count: number) =>
      count === 1 ? "my order" : `my ${count} orders`,
    allMyOrders: "all my orders",
    signUp: "Create account",
    title: "My account",
    unavailable: "We can't show your account right now. Try again in a minute.",
    signOut: "Sign out",
    sellTitle: "Sell tickets",
    sellText:
      "Start your own organiser. Anybody with the link can buy, but your concerts aren't on the front page.",
    organizerName: "Name of your organiser",
    start: "Start selling",
    works: (role: string, organizer: string) => `${role}, ${organizer}`,
    workTitle: "Where you work",
    organizerSoon:
      "The pages for organisers aren't ready yet. They come here soon.",
    sharedTitle: "This is a demo account",
    sharedText:
      "Everyone can use it, so it can't buy tickets or change its password. While you use it, you buy as a guest.",
    changeTitle: "Change your password",
    current: "Current password",
    new: "New password",
    change: "Change password",
    changed: "Your password is changed. You are signed out everywhere else.",
    resetTitle: "Set a new password",
    resetText:
      "We send a link to the demo inbox of the browser where you made the account. It works for 30 minutes.",
    sendLink: "Send the link",
    linkSent:
      "If this address has an account, the link is on its way to the demo inbox.",
    newHint: "At least 15 characters. You sign in again on every device.",
    save: "Save new password",
    newLink: "Send a new link",
    refused: {
      ordersNotAsked:
        "You ordered tickets in this browser. Choose if they go in your account.",
      signInFailed: "This email address and password don't belong together.",
      currentWrong: "This isn't your current password.",
      signInBlocked:
        "Too many wrong passwords. Wait 15 minutes, or set a new password.",
      tooManyAttempts: "Many people are signing in. Try again in a moment.",
      accountBlocked: `${productName} blocked this account.`,
      emailTaken:
        "This address has an account already. Sign in, or choose another.",
      linkExpired: "This link doesn't work any more.",
      organizerLimit: "You have an organiser already.",
      sharedAccount: "A demo account can't do this.",
      unauthenticated: "You aren't signed in any more. Sign in again.",
    } as Record<string, string>,
    fields: {
      name: "Use 1 to 60 characters.",
      organizerName: "Use 2 to 60 characters.",
      passphrase:
        "Use 15 to 128 characters, with at least 5 different ones. Don't use your name, your address or a demo password.",
    },
  },

  inbox: {
    title: "Demo inbox",
    what: "This is a demo inbox. Nothing is sent to a real address.",
    tip: "Tip: copy the link in an email and open it in a private window. That shows what the link is for.",
    unavailable: "We can't show your emails right now. Try again in a minute.",
    empty: "No emails yet. You get one after you pay for tickets.",
    email: "Email",
    notFound:
      "We can't find this email. You can only see it in the browser you ordered with, for 7 days, or in your account.",
    oneUnavailable:
      "We can't show this email right now. Try again in a minute.",
    all: "All emails",
    to: (address: string) => `To ${address},`,
    withLayout: "Show the email with its layout",
    asText: "Show as plain text",
  },
};

export type Texts = typeof en;
