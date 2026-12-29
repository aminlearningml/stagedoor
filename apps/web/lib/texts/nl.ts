import { productName } from "../product.ts";
import type { Texts } from "./en.ts";

const tickets = (count: number): string =>
  `${count} ${count === 1 ? "kaartje" : "kaartjes"}`;

// De Nederlandse woorden van elk scherm, met dezelfde sleutels als en.ts (RFC-007, sectie 12).
// Namen van concerten, zalen en kaartsoorten vertalen we niet.
export const nl: Texts = {
  locale: "nl-NL",

  productName,

  demoBand:
    "Dit is een demosite om van te leren. De concerten zijn verzonnen en er worden geen echte kaartjes verkocht.",
  aboutSite: "Over deze website",
  tickets,

  nav: {
    label: "Van jou",
    more: "Meer",
    myTickets: "Mijn kaartjes",
    inbox: "Demo-inbox",
    sell: "Kaartjes verkopen",
    signIn: "Inloggen",
    account: "Mijn account",
    allConcerts: "Alle concerten",
    language: "Taal",
  },

  common: {
    notFound: "Niet gevonden",
    noPage: "We kunnen deze pagina niet vinden.",
    noAnswer: "We kregen geen antwoord. Probeer het opnieuw.",
    failed: "Dat lukte niet. Laad de pagina opnieuw en probeer het nog eens.",
    email: "E-mailadres",
    madeUpEmail: "Verzonnen e-mailadres",
    emailHint:
      "Gebruik 1 tot 64 letters, cijfers, punten, streepjes, plustekens of liggende streepjes.",
    needsScript: "Zet JavaScript aan om deze pagina te gebruiken.",
    localTime: (city: string) => `tijd in ${city}`,
  },

  concerts: {
    title: "Vind een concert",
    searchTitle: (search: string) => `Zoeken: ${search}`,
    searchLabel: "Naam, artiest, zaal of stad",
    search: "Zoeken",
    later: "Latere concerten",
    tooLong: "Die zoekopdracht is te lang. Probeer minder woorden.",
    unreadable: "We kunnen dit adres niet lezen.",
    unavailable:
      "We kunnen de concerten nu niet laten zien. Probeer het over een minuut opnieuw.",
    nothingFound: (search: string) =>
      `Geen concerten gevonden voor '${search}'. Controleer de spelling, of zoek op een stad.`,
    noMore: "Er zijn geen concerten meer.",
    from: (price: string) => `Vanaf ${price}`,
    newDateToCome: "Nieuwe datum volgt",
  },

  concert: {
    title: "Concert",
    notFound: "We kunnen dit concert niet vinden.",
    date: "Datum",
    doors: "Deuren open",
    starts: "Begin",
    ends: "Einde",
    whoPlays: "Wie speelt",
    venue: "Zaal",
    address: "Adres",
    organizer: "Organisator",
    cancelled: "Geannuleerd",
    postponed: "Uitgesteld",
    postponedLong: "Uitgesteld. De nieuwe datum is nog niet bekend.",
    over: "Dit concert is begonnen of voorbij.",
    newDate: "Nieuwe datum",
    movedFrom: (day: string) => `Verplaatst van ${day}`,
    movedFromVenue: (venue: string) => `Verplaatst van ${venue}`,
    saleEnded: "Verkoop gesloten",
    onSaleFrom: (day: string) => `In de verkoop vanaf ${day}`,
    soldOut: "Uitverkocht",
    salePaused: "Verkoop gepauzeerd",
    fewLeft: "Bijna uitverkocht",
  },

  choose: {
    title: "Kies je kaartjes",
    withFee: (fee: string) => `waarvan ${fee} kosten`,
    numberedSeats: "Genummerde stoelen",
    chooseSeats: "Kies stoelen",
    changeSeats: "Andere stoelen",
    howMany: (ticketType: string) => `Aantal kaartjes: ${ticketType}`,
    upTo: (most: number) => `Kies hoogstens ${most} kaartjes.`,
    code: "Kortingscode",
    useCode: "Code gebruiken",
    removeCode: "Code weghalen",
    codeWorks: (code: string) => `${code} werkt. De prijzen zijn nu lager.`,
    codeNotValid: "Deze code werkt nu niet voor dit concert.",
    hold: "Kaartjes vasthouden",
    holdThese: (count: number, price: string) =>
      `${tickets(count)} vasthouden, ${price}`,
    needsScript: "Zet JavaScript aan om kaartjes vast te houden.",
    toOrder: "Naar je bestelling",
    refused: {
      soldOut:
        "Niet genoeg kaartjes over. Kies er minder, of een andere soort.",
      seatTaken:
        "Iemand anders heeft net een van deze stoelen genomen. Kies opnieuw.",
      notForSale: "Deze kaartjes zijn niet meer te koop.",
      notFound: "Deze kaartjes zijn niet meer te koop.",
      alreadyHolding: "Je houdt al kaartjes vast voor dit concert.",
      codeNotValid:
        "De kortingscode werkt niet meer. Haal hem weg en houd de kaartjes opnieuw vast.",
      noAnswer:
        "We kregen geen antwoord. Druk nog eens op de knop. Je houdt ze niet twee keer vast.",
      other:
        "We konden deze kaartjes niet vasthouden. Laad de pagina opnieuw en probeer het nog eens.",
    },
  },

  seats: {
    title: "Kies je stoelen",
    back: "Terug naar het concert",
    part: "Deel van de zaal",
    show: "Tonen",
    stage: "Podium",
    plan: "Stoelen",
    planHint:
      "Schuif opzij om alle stoelen te zien. Met een toetsenbord gebruik je de pijltjestoetsen.",
    free: "Vrij",
    chosen: "Gekozen",
    taken: "Bezet",
    wheelchair: "Ruimte voor een rolstoel",
    row: (row: string) => `Rij ${row}`,
    seat: (row: string, seat: number) => `Rij ${row}, stoel ${seat}`,
    seatsInRow: (row: string, seats: number[]) =>
      seats.length === 1
        ? `Rij ${row}, stoel ${seats[0]}`
        : `Rij ${row}, stoelen ${seats.slice(0, -1).join(", ")} en ${seats.at(-1)}`,
    none: "Je hebt nog geen stoel gekozen.",
    noneForSale: "Er zijn nu geen genummerde stoelen te koop voor dit concert.",
    note: "Niemand anders kan je stoelen nemen nadat je ze vasthoudt.",
  },

  order: {
    title: "Je bestelling",
    notFound:
      "We kunnen deze bestelling niet vinden. Open haar binnen 7 dagen in de browser waarmee je bestelde, of met de link in je e-mail.",
    notFoundAccount:
      "We kunnen deze bestelling niet in je account vinden. Heb je besteld voordat je inlogde, log dan uit om haar te zien.",
    unavailable:
      "We kunnen je bestelling nu niet laten zien. Probeer het over een minuut opnieuw.",
    heldUntil: "Je kaartjes worden vastgehouden tot",
    payToKeep: "Betaal om ze te houden.",
    late: "Je tijd is om. Deze kaartjes kunnen elk moment weer in de verkoop gaan.",
    declined:
      "Je betaling is niet gelukt. Er is niets afgeschreven. Probeer het opnieuw.",
    checking:
      "We controleren je betaling. Je betaalt niet twee keer. Dit duurt hoogstens ongeveer twee minuten, en deze pagina werkt zichzelf bij.",
    stillChecking: "We controleren je betaling nog.",
    enjoy: "Deze kaartjes zijn van jou. Veel plezier bij het concert.",
    letGo: "Je hebt deze kaartjes losgelaten.",
    returned: "Je hebt al deze kaartjes teruggegeven.",
    concertCancelled: "Dit concert is geannuleerd. Je geld komt vanzelf terug.",
    concertCancelledFree:
      "Dit concert is geannuleerd. Je hebt niets betaald voor deze kaartjes, dus je krijgt geen geld terug.",
    concertCancelledShared:
      "Dit concert is geannuleerd. Wat je voor je eigen kaartjes en cadeaus betaalde, komt vanzelf terug.",
    returnedShared: "Jij of je vrienden hebben al deze kaartjes teruggegeven.",
    concertGone:
      "Dit concert is geannuleerd en deze bestelling heeft geen kaartjes. Je hoeft niets te doen.",
    tooLate: "Je betaling kwam te laat. Je krijgt het hele bedrag terug.",
    backOnSale:
      "Je kaartjes zijn weer te koop, omdat ze niet op tijd zijn betaald.",
    maybeCharged:
      "We controleren je betaling nog. Is er geld afgeschreven, dan krijg je het hele bedrag terug.",
    toConcert: "Naar het concert",
    needsScript:
      "Zet JavaScript aan om te betalen, of om deze kaartjes los te laten.",
    onlyLook:
      "Je hebt deze bestelling geopend met de link uit de e-mail. Hier kun je haar alleen bekijken.",
    linkDead:
      "Deze link werkt niet meer. Open je bestelling in de browser waarmee je bestelde, of gebruik de nieuwste e-mail.",
    labels: {
      paymentDue: "Vastgehouden, nog niet betaald",
      paid: "Betaald",
      expired: "Verlopen",
      cancelled: "Losgelaten",
      checking: "Betaling wordt gecontroleerd",
      returned: "Teruggegeven",
      concertCancelled: "Concert geannuleerd",
    },
    ticketsLabel: "Je kaartjes",
    position: (position: number, count: number) => `${position} van ${count}`,
    ticketReturned: "Teruggegeven",
    ticketShared: (friend: string | undefined) =>
      `${friend ?? "Iemand anders"} heeft het`,
    allShared:
      "Je hebt geen kaartjes meer in deze bestelling. Je vrienden hebben ze.",
    ticketAsked: "Teruggevraagd",
    payment: "Betaling",
    discount: "Korting",
    fee: "Kosten",
    total: "Totaal",
    refundOf: (amount: string) => `Terugbetaling van ${amount}`,
    sentBack: "Teruggestort",
    onItsWay: "Onderweg",
  },

  change: {
    postponed:
      "Dit concert is uitgesteld. Er is nog geen nieuwe datum. Je kaartjes blijven geldig, en je kunt ze ook teruggeven en alles terugkrijgen.",
    postponedFree:
      "Dit concert is uitgesteld. Er is nog geen nieuwe datum. Je kaartjes blijven geldig, en je kunt ze ook teruggeven.",
    rescheduled: (from: string | undefined, to: string) =>
      from
        ? `Dit concert is verplaatst van ${from} naar ${to}. Je kaartjes blijven geldig.`
        : `Dit concert heeft een nieuwe datum: ${to}. Je kaartjes blijven geldig.`,
    placeChanged: (from: string | undefined, to: string) =>
      from
        ? `Dit concert is verplaatst van ${from} naar ${to}. Je kaartjes blijven geldig.`
        : `Dit concert is nu in ${to}. Je kaartjes blijven geldig.`,
    returnBefore: (moment: string) =>
      `Kun je niet komen? Geef ze terug vóór ${moment}, en krijg meteen alles terug.`,
    returnBeforeFree: (moment: string) =>
      `Kun je niet komen? Je kunt ze teruggeven vóór ${moment}.`,
  },

  pay: {
    title: "Betalen",
    emailTips:
      "Probeer bounce@example.com voor een e-mail die niet aankomt, of slow@example.com voor een die een minuut duurt.",
    goesTo: "De bevestiging gaat naar",
    outcome: "Er gaat geen echt geld om. Wat moet deze betaling doen?",
    succeed: "Ze lukt",
    decline: "Ze wordt geweigerd",
    loseAnswer: "Ze lukt, maar het antwoord raakt kwijt",
    pay: (total: string) => `Betaal ${total}`,
    paying: (total: string) => `${total} wordt betaald`,
    letGo: "Laat deze kaartjes los",
    noAnswer:
      "We kregen geen antwoord. Probeer het opnieuw. Je betaalt niet twee keer.",
    failed:
      "We konden deze betaling niet starten. Laad de pagina opnieuw en probeer het nog eens.",
  },

  confirmation: {
    label: "Je bevestiging",
    delivered: "Je bevestiging staat in de demo-inbox.",
    openInbox: "Open de demo-inbox",
    sending: (address: string) => `We sturen je bevestiging naar ${address}.`,
    gaveUp:
      "We konden je bevestiging niet bezorgen. Je vindt je kaartjes altijd hier.",
    failed: "We konden je bevestiging niet versturen. Verstuur haar opnieuw.",
    bounced: (address: string) =>
      `We konden je bevestiging niet bezorgen op ${address}. Verbeter het adres en verstuur haar opnieuw.`,
    bouncedAccount: (address: string) =>
      `We konden je bevestiging niet bezorgen op ${address}. Verstuur haar opnieuw.`,
    needsScript: "Zet JavaScript aan om haar opnieuw te versturen.",
    again: "Bevestiging opnieuw versturen",
    send: "Opnieuw versturen",
    busy: "Bezig met versturen",
  },

  orders: {
    unavailable:
      "We kunnen je kaartjes nu niet laten zien. Probeer het over een minuut opnieuw.",
    noMore: "Er zijn geen bestellingen meer.",
    noneGuest:
      "Je hebt geen kaartjes. We tonen ze 7 dagen, in de browser waarmee je bestelde. Met een account bewaar je ze.",
    noneAccount: "Je hebt nog geen kaartjes in dit account.",
    older: "Oudere bestellingen",
    paid: (count: number) => `${tickets(count)} betaald`,
    held: (count: number) => `${tickets(count)} vastgehouden`,
  },

  share: {
    title: "Stuur een kaartje naar een vriend",
    send: "Naar een vriend sturen",
    linkFor: (friend: string) => `Link voor ${friend}`,
    isPaying: (friend: string) => `${friend} is aan het betalen`,
    back: "Terug naar mijn kaartjes",
    who: "Voor wie is het?",
    whoHint: "Alleen jij ziet dit.",
    how: "Wie betaalt?",
    paid: (price: string) =>
      `Je vriend betaalt ${price}, en jij krijgt je geld terug`,
    gift: "Het is een cadeau",
    make: "Maak de link",
    newLink: (friend: string) => `De link voor ${friend}`,
    once: "Kopieer hem nu. We laten hem maar één keer zien.",
    link: "Link",
    worksUntil: "De link werkt tot",
    lost: "Link kwijt? Trek hem in en maak een nieuwe.",
    keeps: "Het kaartje blijft van jou totdat je vriend het heeft.",
    payingNote: (friend: string) =>
      `${friend} heeft de link geopend en betaalt nu. Betaalt ${friend} niet, dan blijft het kaartje van jou.`,
    takeBack: "Link intrekken",
    nothing: "Je kunt dit kaartje nu niet naar een vriend sturen.",
    label: "Gebruik 1 tot 40 tekens.",
    refused: {
      notShareable: "Je kunt dit kaartje nu niet naar een vriend sturen.",
      organizerBlocked: `${productName} heeft deze organisator geblokkeerd, dus je kunt de kaartjes niet delen.`,
      linkUsed: "Je vriend heeft deze link al gebruikt.",
      notFound: "We kunnen dit kaartje niet meer vinden.",
    },
  },

  forYou: {
    title: "Kaartjes voor jou",
    canHave: (count: number, concert: string) =>
      `Je kunt ${count === 1 ? "een kaartje" : `${count} kaartjes`} krijgen voor ${concert}`,
    until: "Voor jou tot",
    ticket: "Kaartje",
    youPay: "Jij betaalt",
    free: "Niets, het is een cadeau",
    take: (count: number) =>
      count === 1 ? "Neem dit kaartje" : "Neem deze kaartjes",
    payNote: "Daarna heb je minstens 10 minuten om te betalen.",
    giftNote: "Je hoeft niets te betalen.",
    goesTo: "De bevestiging gaat naar",
    dead: "Deze link werkt niet meer. Heb je de kaartjes al genomen, dan staan ze bij Mijn kaartjes. Vraag anders een nieuwe link.",
    unavailable:
      "We kunnen deze link nu niet laten zien. Probeer het over een minuut opnieuw.",
    refused: {
      linkExpired: "Deze link werkt niet meer. Vraag een nieuwe.",
      notShareable: "Dit is je eigen kaartje. Stuur de link naar je vriend.",
      alreadyHolding:
        "Je houdt al kaartjes vast voor dit concert. Betaal ze of laat ze eerst los.",
      otherSession:
        "Je hebt in- of uitgelogd nadat deze pagina openging. Laad de pagina opnieuw om verder te gaan.",
      otherLink:
        "Je hebt na deze pagina een andere link geopend. Laad de pagina opnieuw om die te zien.",
    },
  },

  join: {
    title: "Kom in een team",
    workFor: (organizer: string) => `Werk voor ${organizer}`,
    asks: (organizer: string, role: string) =>
      `${organizer} vraagt je om in het team te komen als ${role}. Je kunt concerten maken en in de verkoop zetten.`,
    until: "De link werkt tot",
    ownAccount: "Hiervoor heb je een eigen account nodig.",
    shared: "Je gebruikt nu een demo-account, en dat kan niet in een team.",
    as: (name: string) => `Je komt erbij als ${name}.`,
    leave: "Je kunt het team altijd verlaten.",
    join: "In het team komen",
    dead: "Deze link werkt niet meer. Zit je al in het team, open dan de pagina's voor organisatoren. Vraag anders een nieuwe link.",
    refused: {
      linkExpired: "Deze link werkt niet meer. Vraag een nieuwe.",
      alreadyMember: "Je werkt al voor deze organisator.",
      sharedAccount: "Een demo-account kan niet in een team.",
      unauthenticated: "Je bent niet meer ingelogd. Log opnieuw in.",
      otherSession:
        "Je hebt in- of uitgelogd nadat deze pagina openging. Laad de pagina opnieuw om verder te gaan.",
      otherLink:
        "Je hebt na deze pagina een andere link geopend. Laad de pagina opnieuw om die te zien.",
    },
  },

  refund: {
    title: "Kaartjes teruggeven",
    returnOne: "Teruggeven",
    returnTickets: "Kaartjes teruggeven",
    which: "Welke kaartjes wil je teruggeven?",
    ticket: (name: string, position: number) => `${name}, kaartje ${position}`,
    why: "Waarom?",
    reasons: {
      ill: "Ik ben ziek",
      cannotAttend: "Ik kan niet komen",
      other: "Iets anders",
    },
    youGet: (amount: string) => `Je krijgt ${amount} terug`,
    chooseFirst: "Kies eerst de kaartjes.",
    feeStays: (fee: string) =>
      `De kosten van ${fee} blijven bij ${productName}. De organisator moet akkoord gaan.`,
    noFee: "De organisator moet akkoord gaan.",
    late: `Binnen 7 dagen voor het begin kijkt ${productName} ook mee.`,
    atOnce: "Niemand hoeft akkoord te gaan. Je geld gaat meteen terug.",
    free: "Deze kaartjes waren gratis, dus er is geen geld om terug te geven.",
    replaces:
      "Je hebt al een verzoek gedaan dat nog wacht. Dit nieuwe verzoek komt ervoor in de plaats.",
    ask: (amount: string) => `Vraag ${amount} terug`,
    giveBack: (count: number) => `${tickets(count)} teruggeven`,
    keep: "Mijn kaartjes houden",
    nothing: "Er is nu niets terug te geven in deze bestelling.",
    requests: "Je verzoeken",
    request: (count: number, amount: string) =>
      `${tickets(count)}, ${amount} terug`,
    open: "De organisator beslist",
    openNote: (organizer: string) =>
      `${organizer} beslist eerst. Tot dan blijven je kaartjes geldig.`,
    inReview: `${productName} controleert het`,
    inReviewNote: `De organisator zei ja. ${productName} kijkt ook mee, omdat het concert al snel is.`,
    approved: "Toegekend",
    declined: "Afgewezen",
    withdrawn: "Ingetrokken",
    takeBack: "Verzoek intrekken",
    refused: {
      requestLimit: "Je kunt voor deze bestelling niet nog eens vragen.",
      ticketShared: "Een vriend betaalt nu voor een van deze kaartjes.",
      concertStarted:
        "Dit concert is begonnen, dus je kunt geen kaartjes teruggeven.",
      concertCancelled:
        "Dit concert is geannuleerd. Je geld komt vanzelf terug.",
      orderClosed: "Deze bestelling heeft geen kaartjes om terug te geven.",
      requestClosed: "Dit verzoek is al beantwoord.",
      invalidInput: "Kies de kaartjes opnieuw.",
    },
  },

  account: {
    signInTitle: "Inloggen",
    signInToContinue: "Log in om verder te gaan.",
    passwordChanged: "Je nieuwe wachtwoord is opgeslagen. Log ermee in.",
    passwordLabel: "Wachtwoord",
    signIn: "Inloggen",
    createLink: "Account maken",
    forgotLink: "Wachtwoord vergeten?",
    haveAccount: "Ik heb een account",
    demoTitle: "Of gebruik een demo-account",
    demoNote:
      "Iedereen mag deze gebruiken. Ze laten de kant van een organisator zien en kunnen geen kaartjes kopen.",
    demoAction: "Gebruiken",
    demoLabel: (name: string) => `Gebruik het account van ${name}`,
    roles: {
      owner: "Eigenaar",
      eventManager: "Evenementmanager",
      support: "Support",
      admin: "Beheerder",
    },
    signUpTitle: "Account maken",
    name: "Naam",
    passwordHint: "Minstens 15 tekens.",
    addOrders: (count: string) =>
      `Zet ${count} uit deze browser in mijn account`,
    myOrders: (count: number) =>
      count === 1 ? "mijn bestelling" : `mijn ${count} bestellingen`,
    allMyOrders: "al mijn bestellingen",
    signUp: "Account maken",
    title: "Mijn account",
    unavailable:
      "We kunnen je account nu niet laten zien. Probeer het over een minuut opnieuw.",
    signOut: "Uitloggen",
    sellTitle: "Kaartjes verkopen",
    sellText:
      "Begin je eigen organisatie. Iedereen met de link kan kopen, maar je concerten staan niet op de voorpagina.",
    organizerName: "Naam van je organisatie",
    start: "Begin met verkopen",
    works: (role: string, organizer: string) => `${role}, ${organizer}`,
    workTitle: "Waar je werkt",
    adminLink: "Open de pagina's van Stagedoor",
    dashboardLink: "Open de pagina's voor organisatoren",
    sharedTitle: "Dit is een demo-account",
    sharedText:
      "Iedereen mag het gebruiken, dus je kunt er geen kaartjes mee kopen en het wachtwoord niet wijzigen. Zolang je het gebruikt, koop je als gast.",
    changeTitle: "Wachtwoord wijzigen",
    current: "Huidig wachtwoord",
    new: "Nieuw wachtwoord",
    change: "Wachtwoord wijzigen",
    changed: "Je wachtwoord is gewijzigd. Je bent overal anders uitgelogd.",
    resetTitle: "Nieuw wachtwoord instellen",
    resetText:
      "We sturen een link naar de demo-inbox van de browser waarin je het account maakte. Hij werkt 30 minuten.",
    sendLink: "Stuur de link",
    linkSent:
      "Als dit adres een account heeft, is de link onderweg naar de demo-inbox.",
    newHint: "Minstens 15 tekens. Je logt op elk apparaat opnieuw in.",
    save: "Nieuw wachtwoord opslaan",
    newLink: "Stuur een nieuwe link",
    refused: {
      ordersNotAsked:
        "Je hebt in deze browser kaartjes besteld. Kies of ze in je account komen.",
      signInFailed: "Dit e-mailadres en wachtwoord horen niet bij elkaar.",
      currentWrong: "Dit is niet je huidige wachtwoord.",
      signInBlocked:
        "Te vaak een verkeerd wachtwoord. Wacht 15 minuten, of stel een nieuw wachtwoord in.",
      tooManyAttempts: "Er loggen veel mensen in. Probeer het zo nog eens.",
      accountBlocked: `${productName} heeft dit account geblokkeerd.`,
      emailTaken: "Dit adres heeft al een account. Log in, of kies een ander.",
      linkExpired: "Deze link werkt niet meer.",
      organizerLimit: "Je hebt al een organisatie.",
      sharedAccount: "Een demo-account kan dit niet.",
      unauthenticated: "Je bent niet meer ingelogd. Log opnieuw in.",
    },
    fields: {
      name: "Gebruik 1 tot 60 tekens.",
      organizerName: "Gebruik 2 tot 60 tekens.",
      passphrase:
        "Gebruik 15 tot 128 tekens, met minstens 5 verschillende. Gebruik niet je naam, je adres of een demo-wachtwoord.",
    },
  },

  organizer: {
    menu: "Organisator",
    concerts: "Concerten",
    requestsMenu: "Terugbetaalverzoeken",
    teamMenu: "Team",
    moneyMenu: "Geld",
    switchTo: (name: string) => `Wissel naar ${name}`,
    who: (name: string, role: string) => `${name}, ${role}`,
    unavailable:
      "We kunnen dit nu niet laten zien. Probeer het over een minuut opnieuw.",
    newConcert: "Nieuw concert",
    lists: { upcoming: "Komend", draft: "Concepten", past: "Voorbij" },
    listsLabel: "Welke concerten",
    empty: {
      upcoming: "Nog geen komende concerten.",
      draft: "Geen concepten. Maak een nieuw concert.",
      past: "Geen concerten voorbij.",
    },
    older: "Meer tonen",
    ownNote:
      "Alleen mensen met de link vinden je concerten. Open een concert om de link te kopiëren.",
    columns: {
      concert: "Concert",
      venue: "Zaal",
      sold: "Verkocht",
      income: "Inkomsten",
      status: "Status",
    },
    soldOf: (sold: string, capacity: string) => `${sold} van ${capacity}`,
    draft: "Concept",
    onSale: "In de verkoop",
    over: "Voorbij",
    paused: "Gepauzeerd",
    pausedTypes: (count: number) =>
      count === 1 ? "1 soort gepauzeerd" : `${count} soorten gepauzeerd`,

    tabsLabel: "Over dit concert",
    tabs: {
      sales: "Verkoop",
      orders: "Bestellingen",
      codes: "Codes",
      share: "Kaartjes delen",
    },
    notFound: "We kunnen dit concert niet vinden.",
    summary: (held: string, left: string) =>
      `${held} worden nu vastgehouden, en ${left} zijn over.`,
    soldTickets: (sold: string, capacity: string) =>
      `${sold} van ${capacity} kaartjes verkocht.`,
    yourIncome: (income: string) => `Je inkomsten zijn ${income}.`,
    typeColumns: {
      type: "Kaartsoort",
      pays: "Klant betaalt",
      sold: "Verkocht",
      held: "Vastgehouden",
      left: "Over",
      sale: "Verkoop",
    },
    types: "Kaartsoorten",
    noTypes: "Nog geen kaartsoorten.",
    saleStatus: {
      paused: "Gepauzeerd",
      withdrawn: "Ingetrokken",
      saleEnded: "Verkoop gesloten",
      soldOut: "Uitverkocht",
      onSaleLater: "Nog niet in de verkoop",
      onSale: "In de verkoop",
    },
    pause: "Pauzeren",
    pauseType: (name: string) => `Pauzeer de verkoop van ${name}`,
    resume: "Hervatten",
    resumeType: (name: string) => `Hervat de verkoop van ${name}`,
    linkTitle: "Link naar je concert",
    copyLink: "Link kopiëren",
    copied: "Gekopieerd",
    openPage: "Open de openbare pagina",
    draftNote:
      "Alleen je team ziet dit concept. Publiceer het om kaartjes te verkopen.",
    publish: "Publiceren",
    publishSure: "Hierna kun je het formulier niet meer wijzigen. Publiceren?",
    publishYes: "Nu publiceren",
    ownerPublishes: "Je mag dit concert niet publiceren. Vraag de eigenaar.",
    edit: "Wijzigen",
    remove: "Verwijderen",
    removeSure: "Dit concept verwijderen? Dat kun je niet ongedaan maken.",
    removeYes: "Concept verwijderen",
    notYet: "Nog niet",
    moveOrCancel: "Verplaatsen of annuleren",
    example: "Dit is een van onze voorbeelden, dus niemand kan het wijzigen.",
    disappears: (moment: string) =>
      `Dit concert verdwijnt op ${moment}, of eerder als veel bezoekers er een maken.`,
    refunds: {
      title: "Geld dat teruggaat",
      waiting: (count: number) => `Bestellingen nog te verwerken: ${count}`,
      open: (count: number) => `Terugbetalingen onderweg: ${count}`,
      done: (count: number, total: string) =>
        `Terugbetalingen verstuurd: ${count}, samen ${total}`,
    },

    form: {
      newTitle: "Nieuw concert",
      editTitle: (name: string) => `${name} wijzigen`,
      shared: "Dit is een demo-account, dus anderen zien wat je maakt.",
      what: "Wie en waar",
      mainAct: "Hoofdact",
      act: (number: number) => `Act ${number}`,
      addAct: "Nog een act toevoegen",
      removeAct: (number: number) => `Act ${number} verwijderen`,
      removeActShort: "Verwijderen",
      choose: "Kies",
      name: "Naam van het concert",
      nameHint: "Leeg: de naam van de hoofdact.",
      venue: "Zaal",
      venueIn: (name: string, city: string) => `${name}, ${city}`,
      seats: "Genummerde stoelen",
      noSeats: "Geen genummerde stoelen",
      when: "Wanneer",
      clock: (city: string) => `Volgens de klok van de zaal, ${city}.`,
      date: "Datum",
      doors: "Deuren",
      start: "Begin",
      end: "Einde",
      capacity: "Plaatsen te koop",
      capacityHint: (most: string) => `Hoogstens ${most} in deze zaal.`,
      types: "Kaartsoorten",
      type: (number: number) => `Kaartsoort ${number}`,
      typeName: "Naam",
      area: "Vak",
      price: (currency: string) => `Prijs in ${currency}`,
      priceHint: "Zonder onze kosten, zoals 34.50.",
      typeCapacity: "Plaatsen van deze soort",
      typeCapacityHint: "Leeg: geen eigen grens.",
      from: "Verkoop begint",
      fromHint: "Leeg: meteen.",
      through: "Verkoop eindigt",
      throughHint: "Leeg: als het concert begint.",
      addType: "Kaartsoort toevoegen",
      removeType: (number: number) => `Kaartsoort ${number} verwijderen`,
      removeTypeShort: "Deze soort verwijderen",
      save: "Concept opslaan",
      cancel: "Terug zonder opslaan",
      reload: "Bekijk de nieuwste versie",
    },

    change: {
      title: (name: string) => `${name} verplaatsen of annuleren`,
      sold: (count: string) =>
        `Kaartjes verkocht: ${count}. Iedereen met een kaartje krijgt een e-mail.`,
      move: "Verplaatsen",
      seatsStay: (venue: string) =>
        `Een concert met genummerde stoelen blijft in ${venue}.`,
      moveNote: "Klanten kunnen daarna een tijdje kaartjes teruggeven.",
      moveButton: "Concert verplaatsen",
      moved: "Het concert is verplaatst.",
      postpone: "Nog geen nieuwe datum",
      postponeText: "De verkoop stopt totdat je een datum kiest.",
      postponeButton: "Uitstellen",
      cancel: "Annuleren",
      cancelText:
        "Iedereen krijgt het geld terug. Dit kun je niet ongedaan maken.",
      typeName: (name: string) => `Typ "${name}" om te annuleren`,
      cancelButton: "Concert annuleren",
      nothing: "Dit concert kan niet verplaatst of geannuleerd worden.",
      shared:
        "Een demo-account kan geen concert verplaatsen of annuleren. Maak een account en begin je eigen organisatie om het te proberen.",
    },

    orders: {
      columns: {
        order: "Bestelling",
        tickets: "Kaartjes",
        paid: "Betaald",
        back: "Teruggestort",
        status: "Status",
      },
      label: "Bestellingen",
      none: "Nog geen bestellingen.",
      private: "Je ziet nooit de naam of het adres van een klant.",
      item: (count: number, name: string) => `${count} × ${name}`,
      paid: "Betaald",
      cancelled: "Geannuleerd",
      returned: (count: number) => `${count} teruggegeven`,
      forbidden: "Je mag de bestellingen van dit concert niet zien.",
    },

    codes: {
      label: "Kortingscodes",
      columns: {
        code: "Code",
        off: "Korting",
        used: "Gebruikt",
        until: "Werkt tot",
        status: "Status",
      },
      none: "Nog geen codes.",
      used: (uses: number, most: number) => `${uses} van ${most}`,
      untilStart: "Het begin",
      works: "Werkt",
      pause: "Pauzeren",
      pauseCode: (code: string) => `Pauzeer de code ${code}`,
      resume: "Hervatten",
      resumeCode: (code: string) => `Hervat de code ${code}`,
      newTitle: "Nieuwe code",
      code: "Code",
      codeHint: "4 tot 20 letters en cijfers.",
      kind: "Soort",
      percentage: "Percentage",
      amount: (currency: string) => `Bedrag in ${currency}`,
      value: "Korting",
      most: "Hoogstens aantal bestellingen",
      until: "Laatste dag",
      untilHint: "Leeg: tot het concert begint.",
      make: "Code maken",
      note: "De korting gaat van jouw deel af, voor elke kaartsoort.",
      forbidden: "Je mag de codes van dit concert niet zien.",
    },

    requests: {
      title: "Terugbetaalverzoeken",
      intro:
        "Jij beslist eerst. Vraagt een klant laat, dan controleert Stagedoor je ja ook.",
      none: "Er wachten geen verzoeken.",
      columns: {
        request: "Verzoek",
        reason: "Reden",
        back: "Gaat terug",
        answer: "Antwoord",
      },
      reasons: { ill: "Ziek", cannotAttend: "Kan niet komen", other: "Anders" },
      seat: (row: string, seat: number) => `rij ${row}, stoel ${seat}`,
      asked: (moment: string) => `Gevraagd op ${moment}`,
      accept: "Toekennen",
      acceptOf: (name: string) => `Ken het verzoek voor ${name} toe`,
      decline: "Afwijzen",
      declineOf: (name: string) => `Wijs het verzoek voor ${name} af`,
      why: "Waarom wijs je af? De klant leest dit.",
      send: "Stuur de afwijzing",
      back: "Terug",
      shared:
        "Een demo-account kan geen verzoek beantwoorden. Maak een account en begin je eigen organisatie om het te proberen.",
      forbidden: "Alleen de eigenaar beantwoordt terugbetaalverzoeken.",
    },

    share: {
      limit: "Kaartjes die je zelf deelt",
      limitHint: "Je kunt 0 tot 10 kiezen.",
      save: "Opslaan",
      shared: (count: number, most: number) => `${count} van ${most} gedeeld.`,
      chooseFirst: "Kies eerst hoeveel kaartjes je zelf wilt delen.",
      full: "Je hebt ze allemaal gedeeld. Kies een hoger aantal, of trek een link in.",
      closed:
        "Dit concert is begonnen of geannuleerd, dus je kunt geen kaartjes delen.",
      newTitle: "Nieuwe link",
      type: "Kaartsoort",
      count: "Kaartjes",
      forWhom: "Voor wie?",
      forWhomHint: "Alleen je team ziet dit.",
      kind: "Wie betaalt?",
      paid: (price: string) => `Zij betalen ${price}`,
      theyPay: "Zij betalen",
      gift: "Het is een cadeau",
      seats: (most: number) =>
        `Kies hoogstens ${most} stoelen op de plattegrond.`,
      make: "Link maken",
      links: "Links",
      none: "Nog geen links.",
      columns: {
        for: "Voor",
        tickets: "Kaartjes",
        pays: "Betaalt",
        status: "Status",
      },
      openUntil: "Open tot",
      used: "Gebruikt",
      withdrawn: "Ingetrokken",
      expired: "Te laat",
      takeBack: "Intrekken",
      takeBackOf: (name: string) => `Trek de link voor ${name} in`,
      demo: "Een demo-account kan geen kaartjes delen. Maak een account en begin je eigen organisatie om het te proberen.",
      forbidden: "Je mag geen kaartjes van dit concert delen.",
    },

    team: {
      title: "Team",
      intro:
        "Een evenementmanager maakt en publiceert concerten. Alleen jij ziet de inkomsten, en alleen jij annuleert, verplaatst en beslist over terugbetalingen.",
      columns: { name: "Naam", role: "Rol", since: "Sinds", change: "" },
      remove: "Verwijderen",
      removeOf: (name: string) => `Verwijder ${name}`,
      removeSure: (name: string) =>
        `${name} uit je team verwijderen? De toegang stopt meteen, en open links van deze persoon werken niet meer.`,
      addTitle: "Evenementmanager toevoegen",
      forWhom: "Voor wie?",
      forWhomHint: "Alleen jij ziet dit. Ze komen erbij met hun eigen account.",
      make: "Link maken",
      links: "Open links",
      linkColumns: { for: "Link voor", status: "Status" },
      onlyOwner: "Alleen de eigenaar ziet wie hier werkt.",
      leave: "Dit team verlaten",
      leaveSure: (name: string) =>
        `${name} verlaten? Je hebt een nieuwe link nodig om terug te komen.`,
      leaveYes: "Nu verlaten",
      demo: "Een demo-account kan het team niet zien of wijzigen. Maak een account en begin je eigen organisatie om het te proberen.",
    },

    money: {
      title: "Geld",
      notPaid: (total: string) => `${total} is nog niet uitbetaald.`,
      ready: (ready: string) =>
        `${ready} gaat mee met de volgende uitbetaling.`,
      nothing: "Er is nog geen geld. Het komt met je eerste verkoop.",
      when: "We betalen uit 7 dagen na een concert, als er geen terugbetaalverzoek wacht.",
      account: "Gaat naar",
      noAccount: "Je hebt nog geen rekening, dus we kunnen niet uitbetalen.",
      endsIn: (holder: string, number: string) => `${holder}, ${number}`,
      usableFrom: "Deze rekening is nieuw. We gebruiken haar vanaf",
      change: "Rekening wijzigen",
      add: "Rekening toevoegen",
      holder: "Naam op de rekening",
      number: "Verzonnen rekeningnummer",
      numberHint: "TEST en 8 cijfers. Gebruik nooit een echt nummer.",
      waits:
        "Om je geld veilig te houden, gebruiken we een gewijzigde rekening na 3 dagen.",
      save: "Rekening opslaan",
      cancel: "Laat zoals het is",
      demo: "Een demo-account kan niet kiezen waar het geld heen gaat.",
      payouts: "Uitbetalingen",
      payoutColumns: { date: "Datum", amount: "Bedrag", status: "Status" },
      noPayouts: "Nog geen uitbetalingen.",
      open: "Onderweg",
      complete: "Betaald",
      failed: "Mislukt, we proberen het opnieuw",
      entries: "Wat binnenkwam en wegging",
      noEntries: "Nog niets.",
      entryColumns: { what: "Wat", concert: "Concert", amount: "Bedrag" },
      kinds: {
        sale: "Verkoop",
        refund: "Terugbetaling",
        paymentCost: "Betaalkosten",
      },
      forbidden: "Alleen de eigenaar ziet het geld.",
    },

    createAccount: "Account maken",

    refused: {
      noAnswer: "We kregen geen antwoord. Laad de pagina opnieuw en kijk.",
      unauthenticated: "Je bent niet meer ingelogd. Log opnieuw in.",
      forbidden: "Je rol mag dit niet.",
      notFound: "We kunnen dit niet meer vinden. Laad de pagina opnieuw.",
      sharedAccount: "Een demo-account kan dit niet.",
      exampleConcert:
        "Dit is een van onze voorbeelden. Niemand kan het wijzigen.",
      alreadyPublished: "Dit concert is al gepubliceerd.",
      changedMeanwhile:
        "Iemand heeft dit concert gewijzigd. Laad de pagina opnieuw.",
      notReady:
        "Voeg een kaartsoort toe die nog te koop is, en een begin in de toekomst.",
      notPublished: "Dit concert is niet gepubliceerd.",
      notForSale: "Deze kaartsoort kan niet verkocht worden.",
      concertLimit: "Je hebt het hoogste aantal concerten dat kan.",
      organizerBlocked: `${productName} heeft deze organisator geblokkeerd.`,
      concertStarted: "Dit concert is begonnen.",
      concertCancelled: "Dit concert is geannuleerd.",
      alreadyMoved: "Dit concert heeft al een nieuwe datum.",
      requestClosed: "Dit verzoek is al beantwoord.",
      codeTaken: "Dit concert heeft deze code al.",
      codeLimit: "Dit concert heeft het hoogste aantal codes dat kan.",
      tooManyAttempts: "Er gebeurt te veel. Probeer het zo nog eens.",
      invalidInput: "Controleer wat je hebt ingevuld.",
      shareLimit: "Dit is meer dan je wilde delen.",
      soldOut: "Niet genoeg kaartjes over.",
      seatTaken: "Iemand anders heeft een van deze stoelen. Kies opnieuw.",
      linkUsed: "Iemand heeft deze link al gebruikt.",
      teamLimit: "Je team is vol. Verwijder iemand of trek een link in.",
    },

    fields: {
      name: "Gebruik hoogstens 100 tekens.",
      performerIds: "Kies 1 tot 5 artiesten, elk één keer.",
      placeId: "Kies een zaal met ruimte voor alle kaartjes.",
      seatMapId: "Kies de stoelen van deze zaal.",
      doorTime: "De deuren gaan hoogstens 12 uur voor het begin open.",
      startDate: "Kies een dag in de toekomst, hoogstens 2 jaar vooruit.",
      endDate: "Het einde is na het begin, hoogstens 24 uur later.",
      capacity: "Gebruik een aantal dat in de zaal past.",
      offers: "Gebruik hoogstens 5 kaartsoorten, of 10 met genummerde stoelen.",
      offerName: "Gebruik elke naam één keer.",
      offerSeatMapAreaId: "Kies een vak.",
      offerPriceInCents: "Gebruik een prijs van 1.00 tot 1000.00.",
      offerCapacity: "Gebruik een aantal van 1 tot de plaatsen te koop.",
      offerValidFrom: "De verkoop begint voor het concert.",
      offerValidThrough:
        "De verkoop eindigt na het begin ervan, voor het concert.",
      reason: "Schrijf 5 tot 500 tekens.",
      code: "Gebruik 4 tot 20 letters en cijfers.",
      value: "Gebruik een percentage van 1 tot 90, of een bedrag.",
      validThrough: "Kies een dag in de toekomst.",
      maximumUses: "Gebruik een aantal van 1 of meer.",
      label: "Gebruik 1 tot 40 tekens.",
      ticketLimit: "Gebruik 0 tot 10, en niet minder dan je al hebt gedeeld.",
      ticketCount: "Gebruik 1 tot 4 kaartjes.",
      seatIds: "Kies 1 tot 4 vrije stoelen.",
      holderName: "Gebruik 2 tot 100 tekens.",
      accountNumber: "Gebruik TEST en 8 cijfers, zoals TEST12345678.",
    },
  },

  admin: {
    menu: {
      refunds: "Late terugbetalingen",
      find: "Account zoeken",
      organisers: "Organisatoren",
      fees: "Kosten en acties",
    },
    forbidden: "Je rol mag dit niet zien.",
    why: "Waarom? 5 tot 500 tekens",
    back: "Terug",

    refunds: {
      title: "Late terugbetaalverzoeken",
      intro:
        "De organisator zei ja, maar de klant vroeg het minder dan 7 dagen voor het begin. Jij beslist.",
      none: "Er wacht geen verzoek op jou.",
      columns: {
        request: "Verzoek",
        customer: "Klant",
        reason: "Reden",
        back: "Gaat terug",
        answer: "Je antwoord",
      },
      ticketsOf: (count: number, order: string) =>
        `${tickets(count)}, bestelling ${order}`,
      noEmail: "Geen adres",
      accept: "Toekennen",
      acceptOf: (what: string) => `Ken het verzoek voor ${what} toe`,
      decline: "Afwijzen",
      declineOf: (what: string) => `Wijs het verzoek voor ${what} af`,
      whyNo: "Waarom niet? De klant leest dit.",
      send: "Stuur de afwijzing",
    },

    find: {
      title: "Zoek een account of bestelling",
      label: "Exact e-mailadres, of bestelnummer",
      find: "Zoeken",
      noAccount: "Geen account heeft precies dit adres.",
      noOrder: "Er is geen bestelling met dit nummer.",
      since: (email: string, day: string) => `${email}. Sinds ${day}.`,
      worksFor: (names: string) => `Werkt voor ${names}.`,
      nobody: "Werkt voor niemand.",
      canSignIn: "Kan inloggen",
      blocked: "Geblokkeerd",
      block: "Account blokkeren",
      unblock: "Account deblokkeren",
      order: (id: string) => `Bestelling ${id}`,
      rows: {
        concert: "Concert",
        tickets: "Kaartjes",
        customer: "Klant",
        account: "Account",
        status: "Status",
        total: "Totaal",
      },
      noCustomer: "Nog niet bekend",
      noOwnAccount: "Gekocht als gast",
      openAccount: "Toon dit account",
      statuses: {
        paymentDue: "Wacht op betaling",
        paid: "Betaald",
        cancelled: "Geannuleerd",
        expired: "Niet op tijd betaald",
      },
    },

    organisers: {
      title: "Organisatoren",
      intro: "Open een organisator om de concerten te zien.",
      none: "Er zijn geen organisatoren.",
      columns: {
        name: "Organisator",
        since: "Sinds",
        status: "Status",
        change: "",
      },
      active: "Actief",
      blocked: "Geblokkeerd",
      block: "Blokkeren",
      blockOf: (name: string) => `Blokkeer ${name}`,
      unblock: "Deblokkeren",
      unblockOf: (name: string) => `Deblokkeer ${name}`,
    },

    fees: {
      title: "Kosten en acties",
      ours: "Onze kosten per kaartje",
      percentage: "Percentage",
      fixed: (currency: string) => `Plus, in ${currency}`,
      languages: "Talen van de website",
      english: "Engels (altijd aan)",
      dutch: "Nederlands",
      change: "Kosten wijzigen",
      keeps: "Concerten die al in de verkoop zijn, houden hun kosten.",
      now: (percentage: string, amounts: string) =>
        `${percentage}% plus ${amounts} per kaartje.`,
      earned: "Wat we verdienden",
      nothingEarned: "Nog niets.",
      without: "Zonder de kosten die terugingen.",
      promotions: "Acties op onze kosten, voor alle concerten",
      noPromotions: "Nog geen acties.",
      columns: {
        name: "Actie",
        off: "Korting op onze kosten",
        from: "Van",
        until: "Tot en met",
        change: "",
      },
      percentOff: (value: number) => `${value}%`,
      amountOff: (price: string) => `${price} per kaartje`,
      ended: "Afgelopen",
      end: "Nu stoppen",
      endOf: (name: string) => `Stop ${name} nu`,
      endSure: (name: string) => `${name} nu stoppen?`,
      endYes: "Ja, stoppen",
      new: "Nieuwe actie",
      name: "Naam",
      kind: "Soort",
      kinds: { percentage: "Een percentage", amount: "Een bedrag" },
      value: "Percentage, of bedrag",
      currency: "Valuta",
      validFrom: "Eerste dag",
      validThrough: "Laatste dag",
      start: "Actie starten",
    },

    refused: {
      noAnswer: "We kregen geen antwoord. Laad de pagina opnieuw en kijk.",
      unauthenticated: "Je bent niet meer ingelogd. Log opnieuw in.",
      forbidden: "Je rol mag dit niet.",
      notFound: "We kunnen dit niet meer vinden. Laad de pagina opnieuw.",
      requestClosed: "Dit verzoek is al beantwoord.",
      waitingForOrganizer: "De organisator heeft nog niet geantwoord.",
      changedMeanwhile:
        "Een collega heeft dit gewijzigd. Laad de pagina opnieuw.",
      tooManyAttempts: "Er gebeurt te veel. Probeer het zo nog eens.",
      invalidInput: "Controleer wat je hebt ingevuld.",
    },

    fields: {
      reason: "Schrijf 5 tot 500 tekens.",
      declineReason: "Schrijf 5 tot 500 tekens.",
      feeBasisPoints: "Gebruik een percentage van 0 tot 20, zoals 4.5.",
      currencyFees: "Gebruik een bedrag van 0 tot 5.00.",
      languages: "Engels blijft altijd aan.",
      name: "Gebruik 2 tot 60 tekens.",
      value: "Gebruik een percentage van 1 tot 100, of een bedrag.",
      priceCurrency: "Kies een valuta die kosten heeft.",
      validFrom: "Kies de eerste dag.",
      validThrough: "De laatste dag is de eerste dag of later.",
    },
  },

  inbox: {
    title: "Demo-inbox",
    what: "Dit is een demo-inbox. Er wordt niets naar een echt adres gestuurd.",
    tip: "Tip: kopieer de link in een e-mail en open hem in een privévenster. Dan zie je waar de link voor is.",
    unavailable:
      "We kunnen je e-mails nu niet laten zien. Probeer het over een minuut opnieuw.",
    empty: "Nog geen e-mails. Je krijgt er een nadat je kaartjes betaalt.",
    email: "E-mail",
    notFound:
      "We kunnen deze e-mail niet vinden. Je ziet hem alleen 7 dagen in de browser waarmee je bestelde, of in je account.",
    oneUnavailable:
      "We kunnen deze e-mail nu niet laten zien. Probeer het over een minuut opnieuw.",
    all: "Alle e-mails",
    to: (address: string) => `Aan ${address},`,
    withLayout: "Toon de e-mail met opmaak",
    asText: "Toon als gewone tekst",
  },
};
