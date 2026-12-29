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
    concertCancelledFree:
      "This concert is cancelled. You paid nothing for these tickets, so no money comes back to you.",
    concertCancelledShared:
      "This concert is cancelled. What you paid for your own tickets and for gifts comes back by itself.",
    returnedShared: "You or your friends returned all these tickets.",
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
    ticketShared: (friend: string | undefined) =>
      `${friend ?? "Someone else"} has it`,
    allShared:
      "You have no tickets left in this order. Your friends have them.",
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
    postponedFree:
      "This concert is postponed. There is no new date yet. Your tickets stay valid, and you can also return them.",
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
    returnBeforeFree: (moment: string) =>
      `Can't come? You can return them before ${moment}.`,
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

  /** A customer sends a ticket to a friend (RFC-007, section 11). */
  share: {
    title: "Send a ticket to a friend",
    send: "Send to a friend",
    linkFor: (friend: string) => `Link for ${friend}`,
    isPaying: (friend: string) => `${friend} is paying`,
    back: "Back to my tickets",
    who: "Who is it for?",
    whoHint: "Only you see this.",
    how: "Who pays?",
    paid: (price: string) =>
      `Your friend pays ${price}, and you get your money back`,
    gift: "It's a gift",
    make: "Make the link",
    newLink: (friend: string) => `The link for ${friend}`,
    once: "Copy it now. We show it only once.",
    link: "Link",
    worksUntil: "The link works until",
    lost: "Lost the link? Take it back, and make a new one.",
    keeps: "The ticket stays yours until your friend has it.",
    payingNote: (friend: string) =>
      `${friend} opened the link and is paying now. If they don't pay, the ticket stays yours.`,
    takeBack: "Take back the link",
    nothing: "You can't send this ticket to a friend now.",
    label: "Use 1 to 40 characters.",
    refused: {
      notShareable: "You can't send this ticket to a friend now.",
      organizerBlocked: `${productName} blocked this organiser, so you can't share its tickets.`,
      linkUsed: "Your friend has used this link already.",
      notFound: "We can't find this ticket any more.",
    } as Record<string, string>,
  },

  /** What someone sees who opens a link to tickets. */
  forYou: {
    title: "Tickets for you",
    canHave: (count: number, concert: string) =>
      `You can have ${count === 1 ? "a ticket" : `${count} tickets`} for ${concert}`,
    until: "For you until",
    ticket: "Ticket",
    youPay: "You pay",
    free: "Nothing, it's a gift",
    take: (count: number) =>
      count === 1 ? "Take this ticket" : "Take these tickets",
    payNote: "You have at least 10 minutes to pay after this.",
    giftNote: "There is nothing to pay.",
    goesTo: "The confirmation goes to",
    dead: "This link doesn't work any more. If you took the tickets already, they are in My tickets. Otherwise ask for a new link.",
    unavailable: "We can't show this link right now. Try again in a minute.",
    refused: {
      linkExpired: "This link doesn't work any more. Ask for a new one.",
      notShareable: "This is your own ticket. Send the link to your friend.",
      alreadyHolding:
        "You already hold tickets for this concert. Pay for them or let them go first.",
      otherSession:
        "You signed in or out after this page opened. Reload the page to go on.",
      otherLink:
        "You opened another link after this page. Reload the page to see that one.",
    } as Record<string, string>,
  },

  /** What someone sees who opens a link to work for an organiser. */
  join: {
    title: "Join a team",
    workFor: (organizer: string) => `Work for ${organizer}`,
    asks: (organizer: string, role: string) =>
      `${organizer} asks you to join their team as ${role}. You can make concerts and put them on sale.`,
    until: "The link works until",
    ownAccount: "You need your own account for this.",
    shared: "You use a demo account now, and that can't join a team.",
    as: (name: string) => `You join as ${name}.`,
    leave: "You can leave the team at any time.",
    join: "Join the team",
    dead: "This link doesn't work any more. If you joined already, open the organiser pages. Otherwise ask for a new link.",
    refused: {
      linkExpired: "This link doesn't work any more. Ask for a new one.",
      alreadyMember: "You work for this organiser already.",
      sharedAccount: "A demo account can't join a team.",
      unauthenticated: "You aren't signed in any more. Sign in again.",
      otherSession:
        "You signed in or out after this page opened. Reload the page to go on.",
      otherLink:
        "You opened another link after this page. Reload the page to see that one.",
    } as Record<string, string>,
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
    dashboardLink: "Open the organiser pages",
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

  organizer: {
    menu: "Organiser",
    concerts: "Concerts",
    requestsMenu: "Refund requests",
    teamMenu: "Team",
    moneyMenu: "Money",
    switchTo: (name: string) => `Switch to ${name}`,
    who: (name: string, role: string) => `${name}, ${role}`,
    unavailable: "We can't show this right now. Try again in a minute.",
    newConcert: "New concert",
    lists: { upcoming: "Upcoming", draft: "Drafts", past: "Past" },
    listsLabel: "Which concerts",
    empty: {
      upcoming: "No upcoming concerts yet.",
      draft: "No drafts. Make a new concert.",
      past: "No past concerts.",
    },
    older: "Show more",
    ownNote:
      "Only people with the link find your concerts. Open a concert to copy its link.",
    columns: {
      concert: "Concert",
      venue: "Venue",
      sold: "Sold",
      income: "Income",
      status: "Status",
    },
    soldOf: (sold: string, capacity: string) => `${sold} of ${capacity}`,
    draft: "Draft",
    onSale: "On sale",
    over: "Over",
    paused: "Paused",
    pausedTypes: (count: number) =>
      count === 1 ? "1 type paused" : `${count} types paused`,

    tabsLabel: "About this concert",
    tabs: {
      sales: "Sales",
      orders: "Orders",
      codes: "Codes",
      share: "Share tickets",
    },
    notFound: "We can't find this concert.",
    summary: (held: string, left: string) =>
      `${held} are held now, and ${left} are left.`,
    soldTickets: (sold: string, capacity: string) =>
      `${sold} of ${capacity} tickets sold.`,
    yourIncome: (income: string) => `Your income is ${income}.`,
    typeColumns: {
      type: "Ticket type",
      pays: "Customer pays",
      sold: "Sold",
      held: "Held",
      left: "Left",
      sale: "Sale",
    },
    types: "Ticket types",
    noTypes: "No ticket types yet.",
    saleStatus: {
      paused: "Paused",
      withdrawn: "Withdrawn",
      saleEnded: "Sale ended",
      soldOut: "Sold out",
      onSaleLater: "Not on sale yet",
      onSale: "On sale",
    },
    pause: "Pause",
    pauseType: (name: string) => `Pause the sale of ${name}`,
    resume: "Resume",
    resumeType: (name: string) => `Resume the sale of ${name}`,
    linkTitle: "Link to your concert",
    copyLink: "Copy link",
    copied: "Copied",
    openPage: "Open the public page",
    draftNote: "Only your team sees this draft. Publish it to sell tickets.",
    publish: "Publish",
    publishSure: "After this, you can't change the form. Publish?",
    publishYes: "Publish now",
    ownerPublishes: "You may not publish this concert. Ask the owner.",
    edit: "Change",
    remove: "Delete",
    removeSure: "Delete this draft? You can't undo this.",
    removeYes: "Delete draft",
    notYet: "Not yet",
    moveOrCancel: "Move or cancel",
    example: "This is one of our examples, so nobody can change it.",
    disappears: (moment: string) =>
      `This concert disappears on ${moment}, or sooner when many visitors make one.`,
    refunds: {
      title: "Money going back",
      waiting: (count: number) => `Orders still to handle: ${count}`,
      open: (count: number) => `Refunds on the way: ${count}`,
      done: (count: number, total: string) =>
        `Refunds sent: ${count}, together ${total}`,
    },

    form: {
      newTitle: "New concert",
      editTitle: (name: string) => `Change ${name}`,
      shared: "This is a demo account, so others see what you make.",
      what: "Who and where",
      mainAct: "Main act",
      act: (number: number) => `Act ${number}`,
      addAct: "Add another act",
      removeAct: (number: number) => `Remove act ${number}`,
      removeActShort: "Remove",
      choose: "Choose",
      name: "Name of the concert",
      nameHint: "Empty: the name of the main act.",
      venue: "Venue",
      venueIn: (name: string, city: string) => `${name}, ${city}`,
      seats: "Numbered seats",
      noSeats: "No numbered seats",
      when: "When",
      clock: (city: string) => `On the clock of the venue, ${city}.`,
      date: "Date",
      doors: "Doors",
      start: "Start",
      end: "End",
      capacity: "Places for sale",
      capacityHint: (most: string) => `At most ${most} at this venue.`,
      types: "Ticket types",
      type: (number: number) => `Ticket type ${number}`,
      typeName: "Name",
      area: "Area",
      price: (currency: string) => `Price in ${currency}`,
      priceHint: "Without our fee, such as 34.50.",
      typeCapacity: "Places of this type",
      typeCapacityHint: "Empty: no limit of its own.",
      from: "Sale starts",
      fromHint: "Empty: at once.",
      through: "Sale ends",
      throughHint: "Empty: when the concert starts.",
      addType: "Add a ticket type",
      removeType: (number: number) => `Remove ticket type ${number}`,
      removeTypeShort: "Remove this type",
      save: "Save draft",
      cancel: "Back without saving",
      reload: "Look at the newest version",
    },

    change: {
      title: (name: string) => `Move or cancel ${name}`,
      sold: (count: string) =>
        `Tickets sold: ${count}. Everyone with a ticket gets an email.`,
      move: "Move it",
      seatsStay: (venue: string) =>
        `A concert with numbered seats stays at ${venue}.`,
      moveNote: "Customers can then return tickets for a while.",
      moveButton: "Move concert",
      moved: "The concert is moved.",
      postpone: "No new date yet",
      postponeText: "The sale stops until you choose a date.",
      postponeButton: "Postpone",
      cancel: "Cancel it",
      cancelText: "Everyone gets their money back. You can't undo this.",
      typeName: (name: string) => `Type "${name}" to cancel it`,
      cancelButton: "Cancel concert",
      nothing: "This concert can't be moved or cancelled.",
      shared:
        "A demo account can't move or cancel a concert. Create an account and start your own organiser to try it.",
    },

    orders: {
      columns: {
        order: "Order",
        tickets: "Tickets",
        paid: "Paid",
        back: "Sent back",
        status: "Status",
      },
      label: "Orders",
      none: "No orders yet.",
      private: "You never see the name or address of a customer.",
      item: (count: number, name: string) => `${count} × ${name}`,
      paid: "Paid",
      cancelled: "Cancelled",
      returned: (count: number) => `${count} returned`,
      forbidden: "You may not see the orders of this concert.",
    },

    codes: {
      label: "Discount codes",
      columns: {
        code: "Code",
        off: "Off",
        used: "Used",
        until: "Works until",
        status: "Status",
      },
      none: "No codes yet.",
      used: (uses: number, most: number) => `${uses} of ${most}`,
      untilStart: "The start",
      works: "Works",
      pause: "Pause",
      pauseCode: (code: string) => `Pause the code ${code}`,
      resume: "Resume",
      resumeCode: (code: string) => `Resume the code ${code}`,
      newTitle: "New code",
      code: "Code",
      codeHint: "4 to 20 letters and digits.",
      kind: "Kind",
      percentage: "Percentage",
      amount: (currency: string) => `Amount in ${currency}`,
      value: "Off",
      most: "Orders at most",
      until: "Last day",
      untilHint: "Empty: until the concert starts.",
      make: "Make code",
      note: "The discount comes off your part, for every ticket type.",
      forbidden: "You may not see the codes of this concert.",
    },

    requests: {
      title: "Refund requests",
      intro:
        "You decide first. When a customer asks late, Stagedoor also checks your yes.",
      none: "No requests are waiting.",
      columns: {
        request: "Request",
        reason: "Reason",
        back: "Goes back",
        answer: "Answer",
      },
      reasons: { ill: "Ill", cannotAttend: "Can't come", other: "Other" },
      seat: (row: string, seat: number) => `row ${row}, seat ${seat}`,
      asked: (moment: string) => `Asked ${moment}`,
      accept: "Accept",
      acceptOf: (name: string) => `Accept the request for ${name}`,
      decline: "Decline",
      declineOf: (name: string) => `Decline the request for ${name}`,
      why: "Why do you decline? The customer reads this.",
      send: "Send the no",
      back: "Go back",
      shared:
        "A demo account can't answer a request. Create an account and start your own organiser to try it.",
      forbidden: "Only the owner answers refund requests.",
    },

    share: {
      limit: "Tickets that you share yourself",
      limitHint: "You can choose 0 to 10.",
      save: "Save",
      shared: (count: number, most: number) => `${count} of ${most} shared.`,
      chooseFirst: "Choose first how many tickets you want to share yourself.",
      full: "You have shared all of them. Choose a higher number, or take a link back.",
      closed:
        "This concert has started or is cancelled, so you can't share tickets.",
      newTitle: "New link",
      type: "Ticket type",
      count: "Tickets",
      forWhom: "For whom?",
      forWhomHint: "Only your team sees this.",
      kind: "Who pays?",
      paid: (price: string) => `They pay ${price}`,
      theyPay: "They pay",
      gift: "It's a gift",
      seats: (most: number) => `Choose up to ${most} seats on the plan.`,
      make: "Make link",
      links: "Links",
      none: "No links yet.",
      columns: {
        for: "For",
        tickets: "Tickets",
        pays: "Pays",
        status: "Status",
      },
      openUntil: "Open until",
      used: "Used",
      withdrawn: "Taken back",
      expired: "Too late",
      takeBack: "Take back",
      takeBackOf: (name: string) => `Take back the link for ${name}`,
      demo: "A demo account can't share tickets. Create an account and start your own organiser to try it.",
      forbidden: "You may not share tickets of this concert.",
    },

    team: {
      title: "Team",
      intro:
        "An event manager makes and publishes concerts. Only you see the income, and only you cancel, move and decide about refunds.",
      columns: { name: "Name", role: "Role", since: "Since", change: "" },
      remove: "Remove",
      removeOf: (name: string) => `Remove ${name}`,
      removeSure: (name: string) =>
        `Remove ${name} from your team? They lose access at once, and their open links stop working.`,
      addTitle: "Add an event manager",
      forWhom: "For whom?",
      forWhomHint: "Only you see this. They join with their own account.",
      make: "Make a link",
      links: "Open links",
      linkColumns: { for: "Link for", status: "Status" },
      onlyOwner: "Only the owner sees who works here.",
      leave: "Leave this team",
      leaveSure: (name: string) =>
        `Leave ${name}? You need a new link to come back.`,
      leaveYes: "Leave now",
      demo: "A demo account can't see or change the team. Create an account and start your own organiser to try it.",
    },

    money: {
      title: "Money",
      notPaid: (total: string) => `${total} isn't paid out yet.`,
      ready: (ready: string) => `${ready} goes with the next payout.`,
      nothing: "There is no money yet. It comes with your first sale.",
      when: "We pay out 7 days after a concert, when no refund request waits.",
      account: "Goes to",
      noAccount: "You have no account yet, so we can't pay out.",
      endsIn: (holder: string, number: string) => `${holder}, ${number}`,
      usableFrom: "This account is new. We use it from",
      change: "Change account",
      add: "Add an account",
      holder: "Name on the account",
      number: "Made-up account number",
      numberHint: "TEST and 8 digits. Never use a real number.",
      waits: "To keep your money safe, we use a changed account after 3 days.",
      save: "Save account",
      cancel: "Keep it as it is",
      demo: "A demo account can't choose where the money goes.",
      payouts: "Payouts",
      payoutColumns: { date: "Date", amount: "Amount", status: "Status" },
      noPayouts: "No payouts yet.",
      open: "On its way",
      complete: "Paid",
      failed: "Failed, we try again",
      entries: "What came in and went out",
      noEntries: "Nothing yet.",
      entryColumns: { what: "What", concert: "Concert", amount: "Amount" },
      kinds: { sale: "Sale", refund: "Refund", paymentCost: "Payment costs" },
      forbidden: "Only the owner sees the money.",
    },

    createAccount: "Create an account",

    /** What the backend refused, by its code. */
    refused: {
      noAnswer: "We didn't get an answer. Reload the page and look.",
      unauthenticated: "You aren't signed in any more. Sign in again.",
      forbidden: "Your role may not do this.",
      notFound: "We can't find this any more. Reload the page.",
      sharedAccount: "A demo account can't do this.",
      exampleConcert: "This is one of our examples. Nobody can change it.",
      alreadyPublished: "This concert is published already.",
      changedMeanwhile: "Somebody changed this concert. Reload the page.",
      notReady:
        "Add a ticket type that is still for sale, and a start in the future.",
      notPublished: "This concert isn't published.",
      notForSale: "This ticket type can't be sold.",
      concertLimit: "You have the most concerts that you can have.",
      organizerBlocked: `${productName} blocked this organiser.`,
      concertStarted: "This concert has started.",
      concertCancelled: "This concert is cancelled.",
      alreadyMoved: "This concert has a new date already.",
      requestClosed: "This request has an answer already.",
      codeTaken: "This concert has this code already.",
      codeLimit: "This concert has the most codes that it can have.",
      tooManyAttempts: "Too much is happening. Try again in a moment.",
      invalidInput: "Check what you filled in.",
      shareLimit: "This is more than you chose to share.",
      soldOut: "Not enough tickets left.",
      seatTaken: "Someone else has one of these seats. Choose again.",
      linkUsed: "Someone has used this link already.",
      teamLimit: "Your team is full. Remove someone or take a link back.",
    } as Record<string, string>,

    /** What a field must be, by its name in a refusal. */
    fields: {
      name: "Use at most 100 characters.",
      performerIds: "Choose 1 to 5 artists, each once.",
      placeId: "Choose a venue with room for all tickets.",
      seatMapId: "Choose the seats of this venue.",
      doorTime: "The doors open at most 12 hours before the start.",
      startDate: "Choose a day in the future, at most 2 years away.",
      endDate: "The end is after the start, at most 24 hours later.",
      capacity: "Use a number that fits in the venue.",
      offers: "Use at most 5 ticket types, or 10 with numbered seats.",
      offerName: "Use each name once.",
      offerSeatMapAreaId: "Choose an area.",
      offerPriceInCents: "Use a price from 1.00 to 1000.00.",
      offerCapacity: "Use a number from 1 to the places for sale.",
      offerValidFrom: "The sale starts before the concert.",
      offerValidThrough: "The sale ends after it starts, before the concert.",
      reason: "Write 5 to 500 characters.",
      code: "Use 4 to 20 letters and digits.",
      value: "Use a percentage from 1 to 90, or an amount.",
      validThrough: "Choose a day in the future.",
      maximumUses: "Use a number of 1 or more.",
      label: "Use 1 to 40 characters.",
      ticketLimit: "Use 0 to 10, and not less than you have shared already.",
      ticketCount: "Use 1 to 4 tickets.",
      seatIds: "Choose 1 to 4 seats that are free.",
      holderName: "Use 2 to 100 characters.",
      accountNumber: "Use TEST and 8 digits, such as TEST12345678.",
    } as Record<string, string>,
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
