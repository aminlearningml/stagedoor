// A backend with its own database, and short ways to put tickets on sale and buy them.
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { Webhook } from "standardwebhooks";
import { connectDatabase } from "../src/database.ts";
import {
  demoAccounts,
  platformAccounts,
  platformName,
} from "../src/demo/accounts.ts";
import { writeId } from "../src/ids.ts";
import {
  addMusicEvents,
  addOffers,
  addPlaces,
} from "../src/modules/catalog/index.ts";
import { findReady } from "../src/find-ready.ts";
import { makePayouts, sendPayouts } from "../src/modules/billing/index.ts";
import {
  addOrganizations,
  addRegisteredUser,
  findPlatform,
} from "../src/modules/identity/index.ts";
import { addStock, addStockPools } from "../src/modules/inventory/index.ts";
import {
  sendDueMessages,
  sendMessage,
  type SendSoon,
} from "../src/modules/notifications/index.ts";
import {
  finishOrders,
  finishRefunds,
  handleChanges,
} from "../src/modules/orders/index.ts";
import { createServer } from "../src/server.ts";
import { writeEmails } from "../src/write-emails.ts";
import { fakeEmails } from "./fake-emails.ts";
import { emailWebhookSecret } from "./fake-outside.ts";
import { fakePayments } from "./fake-payments.ts";
import { freshDatabase } from "./fresh-database.ts";

const fields =
  "id orderStatus ticketCount total totalInCents priceCurrency expires isLate musicEvent { id name } orderedItem { name orderQuantity price tickets { id position ticketStatus } } payment { id paymentStatus refund { id refundStatus amount } } confirmation { toRecipient messageStatus isResendable }";
const emailFields = "id toRecipient subject html text dateReceived";
const sales = "sales { capacity sold held left incomeInCents income }";
const organizerFields = `id name version eventStatus datePublished isExample expires hasStarted doorTime startDate endDate location { name } organizer { id name } performer { name } priceCurrency offers { id name priceInCents price priceCurrency validFrom validThrough offerStatus availability ${sales} } ${sales}`;
const platformUser = "id name email isBlocked organizer { id name isBlocked }";
const platformOrganizer = "id name isBlocked";
const seat = "id areaName rowName seatNumber x y isAccessible";
const request =
  "id requestStatus reason amountInCents amount declineReason dateDecided tickets { id ticketStatus seat { id } }";
const refunds = "id reason refundStatus amountInCents tickets { id }";
const change =
  "lastChange { kind previousStartDate previousLocation { name } refundDeadlineDate }";
const money = `id orderStatus refundOption refundedInCents refunded ${change} refundRequests { ${request} } orderedItem { tickets { id ticketStatus seat { id } } } payment { paymentStatus refunds { ${refunds} } }`;
const ofOrganizer = `id orderStatus ticketCount validTicketCount totalInCents refundedInCents refundRequests { ${request} }`;
const changed = `id version eventStatus isCancellable isPostponable isMovable ${change} sales { sold left }`;
const codeFields = "id code kind value uses maximumUses discountStatus";
const promotion = "id name kind value priceCurrency dateEnded";
const settings =
  "version languages feeBasisPoints currencyFees { priceCurrency feeInCents }";
const lines =
  "orderedItem { originalPriceInCents discountInCents feeInCents priceInCents orderQuantity tickets { id } }";
const knownQueries = {
  prices: `query($id: ID!) { musicEvent(id: $id) { lowPriceInCents offers { priceInCents price feeInCents } } }`,
  ownPrices: `query($id: ID!) { organizerMusicEvent(id: $id) { fee { feeBasisPoints feeInCents promotionName } offers { priceInCents customerPriceInCents customerPrice } sales { sold incomeInCents } offers { sales { sold incomeInCents } } discountCodes { ${codeFields} } } }`,
  priced: `query($id: ID!) { order(id: $id) { orderStatus totalInCents discountCode refundedInCents ${lines} refundRequests { requestStatus amountInCents } payment { refunds { reason amountInCents } } } }`,
  discounted:
    "query($musicEventId: ID!, $code: String!) { discountedOffers(musicEventId: $musicEventId, code: $code) { offerId discountInCents priceInCents price } }",
  createCode: `mutation($input: CreateDiscountCodeInput!) { createDiscountCode(input: $input) { ${codeFields} } }`,
  pauseCode: `mutation($input: PauseDiscountCodeInput!) { pauseDiscountCode(input: $input) { ${codeFields} } }`,
  resumeCode: `mutation($input: ResumeDiscountCodeInput!) { resumeDiscountCode(input: $input) { ${codeFields} } }`,
  siteSettings: "{ siteSettings { languages } }",
  settings: `{ platformSettings { ${settings} } }`,
  changeSettings: `mutation($input: ChangePlatformSettingsInput!) { changePlatformSettings(input: $input) { ${settings} } }`,
  promotions: `{ feePromotions { ${promotion} } }`,
  startPromotion: `mutation($input: StartFeePromotionInput!) { startFeePromotion(input: $input) { ${promotion} } }`,
  endPromotion: `mutation($input: EndFeePromotionInput!) { endFeePromotion(input: $input) { ${promotion} } }`,
  platformIncome: "{ platformIncome { priceCurrency feesInCents fees } }",
  finance: `query($organizerId: ID!) { organizerFinance(organizerId: $organizerId) { balances { priceCurrency totalInCents readyInCents } payoutAccount { holderName maskedNumber usableFrom } payouts { id payoutStatus amountInCents priceCurrency } } }`,
  entries: `query($organizerId: ID!, $first: Int, $after: String) { balanceEntries(organizerId: $organizerId, first: $first, after: $after) { entries { kind amountInCents payoutId musicEvent { id } } nextCursor } }`,
  setAccount: `mutation($input: SetPayoutAccountInput!) { setPayoutAccount(input: $input) { holderName maskedNumber usableFrom } }`,
  money: `query($id: ID!) { order(id: $id) { ${money} } }`,
  requestRefund: `mutation($input: RequestRefundInput!) { requestRefund(input: $input) { ${money} } }`,
  withdraw: `mutation($input: WithdrawRefundRequestInput!) { withdrawRefundRequest(input: $input) { ${money} } }`,
  accept: `mutation($input: AcceptRefundRequestInput!) { acceptRefundRequest(input: $input) { request { ${request} } order { ${ofOrganizer} } musicEvent { id } } }`,
  declineRequest: `mutation($input: DeclineRefundRequestInput!) { declineRefundRequest(input: $input) { request { ${request} } } }`,
  review: `mutation($input: ReviewRefundRequestInput!) { reviewRefundRequest(input: $input) { request { ${request} } order { customerEmail } } }`,
  organizerOrders: `query($musicEventId: ID!, $first: Int, $after: String) { organizerOrders(musicEventId: $musicEventId, first: $first, after: $after) { orders { ${ofOrganizer} orderedItem { name tickets { id } } } nextCursor } }`,
  organizerRequests: `query($organizerId: ID!, $requestStatus: RefundRequestStatus) { organizerRefundRequests(organizerId: $organizerId, requestStatus: $requestStatus) { refundRequests { request { id } order { id } } nextCursor } }`,
  platformRequests:
    "{ platformRefundRequests { refundRequests { request { id } order { customerEmail } } nextCursor } }",
  eventRefunds:
    "query($musicEventId: ID!) { musicEventRefunds(musicEventId: $musicEventId) { waitingOrders openRefunds completeRefunds refundedInCents refunded priceCurrency } }",
  cancelConcert: `mutation($input: CancelMusicEventInput!) { cancelMusicEvent(input: $input) { ${changed} } }`,
  postponeConcert: `mutation($input: PostponeMusicEventInput!) { postponeMusicEvent(input: $input) { ${changed} } }`,
  moveConcert: `mutation($input: MoveMusicEventInput!) { moveMusicEvent(input: $input) { ${changed} } }`,
  concertChange: `query($id: ID!) { musicEvent(id: $id) { eventStatus startDate ${change} } }`,
  linkedMoney: `query($id: ID!) { linkedOrder(id: $id) { orderStatus ${change} refunds { ${refunds} } refund { reason } } }`,
  seats: `query($seatMapAreaId: ID!) { seats(seatMapAreaId: $seatMapAreaId) { ${seat} } }`,
  taken:
    "query($musicEventId: ID!, $seatMapAreaId: ID!) { takenSeatIds(musicEventId: $musicEventId, seatMapAreaId: $seatMapAreaId) }",
  orderSeats:
    "query($id: ID!) { order(id: $id) { orderStatus orderedItem { name seats { id rowName seatNumber } tickets { position seat { id } } } } }",
  venueMaps:
    "{ places { id seatMap { id name area { id name kind capacity } } } }",
  concertMap:
    "query($id: ID!) { musicEvent(id: $id) { seatMap { id area { id } } offers { name seatMapArea { name kind } } location { seatMap { id } } } }",
  createSeated:
    "mutation($input: CreateMusicEventInput!) { createMusicEvent(input: $input) { id seatMap { id } offers { name seatMapArea { name } sales { capacity } } sales { capacity left } } }",
  signUp: "mutation($input: SignUpInput!) { signUp(input: $input) { token } }",
  changePassphrase:
    "mutation($input: ChangePasswordInput!) { changePassword(input: $input) }",
  requestReset:
    "mutation($input: RequestPasswordResetInput!) { requestPasswordReset(input: $input) }",
  reset:
    "mutation($input: ResetPasswordInput!) { resetPassword(input: $input) }",
  createOrganizer:
    "mutation($input: CreateOrganizerInput!) { createOrganizer(input: $input) { id name } }",
  me: "{ currentUser { id isShared platformRole { roleName permissions } organizationRole { organizer { id } roleName } } }",
  platformUser: `query($email: String!) { platformUser(email: $email) { ${platformUser} } }`,
  platformOrder: `query($id: ID!) { platformOrder(id: $id) { order { id } customerEmail account { ${platformUser} } } }`,
  platformOrganizers: `query($first: Int, $after: String) { platformOrganizers(first: $first, after: $after) { organizers { ${platformOrganizer} } nextCursor } }`,
  blockUser: `mutation($input: BlockUserInput!) { blockUser(input: $input) { ${platformUser} } }`,
  unblockUser: `mutation($input: UnblockUserInput!) { unblockUser(input: $input) { ${platformUser} } }`,
  blockOrganizer: `mutation($input: BlockOrganizerInput!) { blockOrganizer(input: $input) { ${platformOrganizer} } }`,
  unblockOrganizer: `mutation($input: UnblockOrganizerInput!) { unblockOrganizer(input: $input) { ${platformOrganizer} } }`,
  listed:
    "query($id: ID!) { organizerMusicEvent(id: $id) { id name isListed expires } }",
  signIn:
    "mutation($input: SignInInput!) { signIn(input: $input) { token expires } }",
  signOut: "mutation { signOut }",
  currentUser:
    "{ currentUser { id name email organizationRole { organizer { id name } roleName permissions } } }",
  demoAccounts:
    "{ demoAccounts { email passphrase name roleName organizer { id name } } }",
  organizerList: `query($organizerId: ID!, $list: OrganizerMusicEventList!, $first: Int, $after: String) { organizerMusicEvents(organizerId: $organizerId, list: $list, first: $first, after: $after) { musicEvents { ${organizerFields} } nextCursor } }`,
  organizerOne: `query($id: ID!) { organizerMusicEvent(id: $id) { ${organizerFields} } }`,
  create: `mutation($input: CreateMusicEventInput!) { createMusicEvent(input: $input) { ${organizerFields} } }`,
  update: `mutation($input: UpdateMusicEventInput!) { updateMusicEvent(input: $input) { ${organizerFields} } }`,
  delete:
    "mutation($input: DeleteMusicEventInput!) { deleteMusicEvent(input: $input) }",
  publish: `mutation($input: PublishMusicEventInput!) { publishMusicEvent(input: $input) { ${organizerFields} } }`,
  pause: `mutation($input: PauseOfferInput!) { pauseOffer(input: $input) { ${organizerFields} } }`,
  resume: `mutation($input: ResumeOfferInput!) { resumeOffer(input: $input) { ${organizerFields} } }`,
  choices:
    "{ places { id name priceCurrency timeZone maximumAttendeeCapacity } musicGroups { id name } offerNames }",
  publicOne:
    "query($id: ID!) { musicEvent(id: $id) { id offers { id availability } } }",
  publicSearch:
    "query($search: String) { musicEvents(first: 50, search: $search) { musicEvents { id } } }",
  publicList: "{ musicEvents(first: 50) { musicEvents { id } } }",
  team: "query($organizerId: ID!) { organizerTeam(organizerId: $organizerId) { members { id name roleName } invitations { id label invitationStatus } } }",
  linkedTeam:
    "query($code: String!) { linkedTeamInvitation(code: $code) { organizerName roleName expires } }",
  invite:
    "mutation($input: CreateTeamInvitationInput!) { createTeamInvitation(input: $input) { code invitation { id label invitationStatus } } }",
  withdrawInvite:
    "mutation($input: WithdrawTeamInvitationInput!) { withdrawTeamInvitation(input: $input) { invitationStatus } }",
  join: "mutation($input: AcceptTeamInvitationInput!) { acceptTeamInvitation(input: $input) { id name } }",
  removeMember:
    "mutation($input: RemoveMemberInput!) { removeMember(input: $input) { members { id roleName } } }",
  leave:
    "mutation($input: LeaveOrganizerInput!) { leaveOrganizer(input: $input) }",
  setLimit:
    "mutation($input: SetSharedTicketLimitInput!) { setSharedTicketLimit(input: $input) { sharing { ticketLimit ticketsShared } } }",
  share:
    "mutation($input: ShareOfferInput!) { shareOffer(input: $input) { code invitation { id invitationStatus offerName ticketCount seats { id } expires } } }",
  sharing:
    "query($id: ID!) { organizerMusicEvent(id: $id) { sharing { ticketLimit ticketsShared invitations { id label kind invitationStatus } } sales { sold held left incomeInCents } } }",
  withdrawLink:
    "mutation($input: WithdrawTicketInvitationInput!) { withdrawTicketInvitation(input: $input) { invitationStatus } }",
  linkedTickets:
    "query($code: String!) { linkedTicketInvitation(code: $code) { offerName kind ticketCount totalInCents priceCurrency expires seats { id } musicEvent { id } } }",
  take: "mutation($input: AcceptTicketInvitationInput!) { acceptTicketInvitation(input: $input) { id orderStatus totalInCents ticketCount refundOption expires orderedItem { discountInCents feeInCents priceInCents tickets { id ticketStatus } } } }",
  start: "mutation { startGuestSession { token } }",
  shareTicket:
    "mutation($input: ShareTicketInput!) { shareTicket(input: $input) { code invitation { id invitationStatus seats { id } } } }",
  ticketLinks:
    "query($id: ID!) { order(id: $id) { orderStatus orderedItem { tickets { id ticketStatus isShareable seat { id } invitation { id invitationStatus kind } } } } }",
  setLanguage:
    "mutation($input: SetLanguageInput!) { setLanguage(input: $input) }",
  language: "{ currentUser { language } }",
  place: `mutation($input: PlaceOrderInput!) { placeOrder(input: $input) { ${fields} } }`,
  cancel: `mutation($input: CancelOrderInput!) { cancelOrder(input: $input) { ${fields} } }`,
  pay: `mutation($input: PayOrderInput!) { payOrder(input: $input) { ${fields} } }`,
  resend: `mutation($input: ResendConfirmationInput!) { resendConfirmation(input: $input) { ${fields} } }`,
  messages: `{ messages { ${emailFields} } }`,
  message: `query($id: ID!) { message(id: $id) { ${emailFields} } }`,
  linkedOrder:
    "query($id: ID!) { linkedOrder(id: $id) { id orderStatus ticketCount total musicEvent { name } orderedItem { name tickets { id } } refund { amount } } }",
  order: `query($id: ID!) { order(id: $id) { ${fields} } }`,
  open: `query($musicEventId: ID!) { openOrder(musicEventId: $musicEventId) { ${fields} } }`,
  orders: `query($first: Int, $after: String) { orders(first: $first, after: $after) { orders { ${fields} } nextCursor } }`,
};

export interface OrderAnswer {
  id: string;
  orderStatus: string;
  ticketCount: number;
  total: string;
  totalInCents: number;
  priceCurrency: string;
  expires: string;
  isLate: boolean;
  musicEvent: { id: string; name: string };
  orderedItem: {
    name: string;
    orderQuantity: number;
    price: string;
    tickets: { id: string; position: number; ticketStatus: string }[];
  }[];
  payment: {
    id: string;
    paymentStatus: string;
    refund: { id: string; refundStatus: string; amount: string } | null;
  } | null;
  confirmation: {
    toRecipient: string;
    messageStatus: string;
    isResendable: boolean;
  } | null;
}

export interface EmailAnswer {
  id: string;
  toRecipient: string;
  subject: string;
  html: string;
  text: string;
  dateReceived: string;
}

export interface SalesAnswer {
  capacity: number;
  sold: number;
  held: number;
  left: number;
  incomeInCents: number | null;
  income: string | null;
}

export interface OrganizerConcertAnswer {
  id: string;
  name: string;
  version: number;
  datePublished: string | null;
  isExample: boolean;
  expires: string | null;
  hasStarted: boolean;
  offers: {
    id: string;
    name: string;
    offerStatus: string;
    availability: string | null;
    sales: SalesAnswer;
  }[];
  sales: SalesAnswer;
}

interface Answer {
  data: Record<string, unknown> | null | undefined;
  order: OrderAnswer | null;
  orders: { orders: OrderAnswer[]; nextCursor: string | null } | undefined;
  code: string | undefined;
  /** The field that is wrong, with the code invalidInput. */
  field: string | undefined;
}

type OfferRow = Parameters<typeof addOffers>[1][number];
type EventRow = Parameters<typeof addMusicEvents>[1][number];

const works = async () => {};

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

export async function openBoxOffice() {
  const fresh = await freshDatabase();
  const database = connectDatabase(fresh.url);
  const { db } = database;
  const sql = new pg.Client({ connectionString: fresh.url });
  await sql.connect();
  const payments = fakePayments();
  const emails = fakeEmails();
  const requested: string[] = [];
  const sendSoon: SendSoon = async (_transaction, id) => {
    requested.push(id);
  };
  const writeEmail = writeEmails("https://stagedoor.example");
  const app = await createServer({
    payments,
    emails,
    emailWebhookSecret,
    sendSoon,
    refundSoon: works,
    changeSoon: works,
    demoLogins: [...demoAccounts, ...platformAccounts],
    appKey: "test-app-key",
    db,
    checks: {
      database: works,
      worker: works,
      paymentSimulator: works,
      emailSimulator: works,
    },
    knownQueries,
  });
  const server = app.listen(0);
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const url = `${root}/graphql`;

  const [organizerId] = await addOrganizations(db, [
    { name: "Night Owls", isListed: true },
  ]);
  const [placeId] = await addPlaces(db, [
    {
      name: "The Hall",
      streetAddress: "Street 1",
      addressLocality: "Amsterdam",
      addressCountry: "NL",
      timeZone: "Europe/Amsterdam",
      maximumAttendeeCapacity: 1000,
    },
  ]);

  const available = async (table: string, musicEventId: string) =>
    (
      await sql.query<{ available: number }>(
        `select available from "${table}" where "musicEventId" = $1 order by id`,
        [musicEventId],
      )
    ).rows.map((row) => row.available);

  async function ask(
    id: keyof typeof knownQueries,
    token: string | undefined,
    variables: object = {},
    linkCode?: string,
  ): Promise<Answer> {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-app-key": "test-app-key",
        ...(token && { authorization: `Bearer ${token}` }),
        ...(linkCode && { "x-link-code": linkCode }),
      },
      body: JSON.stringify({ id, variables }),
    });
    const { data, errors } = (await response.json()) as {
      data?: Record<string, unknown> | null;
      errors?: { extensions: { code: string; field?: string } }[];
    };
    return {
      data,
      order: (data?.["placeOrder"] ??
        data?.["cancelOrder"] ??
        data?.["payOrder"] ??
        data?.["resendConfirmation"] ??
        data?.["order"] ??
        data?.["openOrder"] ??
        null) as OrderAnswer | null,
      orders: data?.["orders"] as Answer["orders"],
      code: errors?.[0]?.extensions.code,
      field: errors?.[0]?.extensions.field,
    };
  }

  let people = 0;

  return {
    organizerId: organizerId!,
    placeId: placeId!,

    addOrganizer: async (name: string) =>
      (await addOrganizations(db, [{ name, isListed: true }]))[0]!,

    /** Someone who works for an organiser, signed in. */
    async colleague(
      roleName: string,
      at: string = organizerId!,
      { isShared = true } = {},
    ) {
      people += 1;
      const login = {
        email: `${roleName}-${people}@example.com`,
        passphrase: `a password for ${people}`,
      };
      const id = await addRegisteredUser(db, {
        ...login,
        name: `Person ${people}`,
        roleName,
        organizerId: at,
        // As the demo accounts of an organiser are: no orders, and no waiting after wrong passwords.
        isShared,
      });
      const { data } = await ask("signIn", undefined, { input: login });
      const { token } = data!["signIn"] as { token: string };
      return { ...login, id, token };
    },

    /** Support or an admin of Stagedoor, signed in. */
    async stagedoor(roleName: "support" | "admin") {
      const { organizer: _, ...login } = platformAccounts.find(
        (one) => one.roleName === roleName,
      )!;
      await addRegisteredUser(db, {
        ...login,
        organizerId: await findPlatform(db, platformName),
        isShared: true,
      });
      const { data } = await ask("signIn", undefined, {
        input: { email: login.email, passphrase: login.passphrase },
      });
      return (data!["signIn"] as { token: string }).token;
    },

    /** What the dashboard shows of one concert. */
    async asOrganizer(token: string, id: string) {
      const { data } = await ask("organizerOne", token, { id });
      return data?.["organizerMusicEvent"] as OrganizerConcertAnswer | null;
    },

    url: fresh.url,
    api: url,
    db,
    sql,
    ask,
    payments,
    emails,
    writeEmail,
    /** The messages that the worker was asked to send. */
    requested,

    /** What the worker does with each request, and with everything that is due. */
    sendNow: (id: string) => sendMessage(db, emails, writeEmail, id),
    sendDue: () => sendDueMessages(db, emails, writeEmail),

    /**
     * Lets every message that waits or is being sent be due. The column keeps whole
     * milliseconds, and would round now() up to a moment that hasn't come yet.
     */
    waitForNextAttempt: () =>
      sql.query(
        `update "Message" set "nextAttemptDate" = date_trunc('milliseconds', now()) where "nextAttemptDate" is not null`,
      ),

    /** A report as the email simulator sends it, signed with this secret at this time. */
    async report(
      emailId: string,
      type: string,
      {
        reportId = `report-${emailId}`,
        secret = emailWebhookSecret,
        time = new Date(),
        changeBody = (body: string) => body,
      } = {},
    ): Promise<number> {
      const body = JSON.stringify({ type, data: { emailId } });
      const response = await fetch(`${root}/webhooks/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "webhook-id": reportId,
          "webhook-timestamp": String(Math.floor(time.getTime() / 1000)),
          "webhook-signature": new Webhook(secret).sign(reportId, time, body),
        },
        body: changeBody(body),
      });
      return response.status;
    },

    /** The work of every minute. */
    runJob: async () => {
      await finishOrders(db, payments, sendSoon);
      await finishRefunds(db, payments);
    },
    /** The two jobs that pay organisers. */
    payOrganisers: async () => {
      await makePayouts(db, findReady);
      await sendPayouts(db, payments);
    },

    /** The safety net for changes of concerts. */
    handleChanges: () => handleChanges(db, { sendSoon, refundSoon: works }),

    /** Lets every open payment be older than a minute, so the job asks about it. */
    waitAMinute: () =>
      sql.query(
        `update "Payment" set "dateCreated" = "dateCreated" - interval '1 minute'`,
      ),

    async guest(): Promise<string> {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-app-key": "test-app-key",
        },
        body: '{"id":"start"}',
      });
      const body = (await response.json()) as {
        data: { startGuestSession: { token: string } };
      };
      return body.data.startGuestSession.token;
    },

    /** A concert with a ticket type for each number of places. They can share one pool. */
    async concert(
      places: number[],
      options: {
        shared?: number;
        offer?: Partial<OfferRow>;
        musicEvent?: Partial<EventRow>;
      } = {},
    ) {
      const [musicEventId] = (await addMusicEvents(db, [
        {
          organizerId: organizerId!,
          placeId: placeId!,
          name: "Paper Lanterns",
          startDate: inDays(30),
          datePublished: inDays(-1),
          isListed: true,
          eventStatus: "scheduled",
          ...options.musicEvent,
        },
      ])) as [string];
      // A test with its own ticket types asks for none.
      const offerIds = places.length === 0 ? [] : await addTypes();
      async function addTypes() {
        const added = await addOffers(
          db,
          places.map((_, index) => ({
            musicEventId,
            name: `Type ${index + 1}`,
            priceInCents: 1050 * (index + 1),
            priceCurrency: "EUR",
            validFrom: inDays(-1),
            offerStatus: "active" as const,
            ...options.offer,
          })),
        );
        const poolSizes = options.shared ? [options.shared] : places;
        const pools = await addStockPools(
          db,
          poolSizes.map((size) => ({
            musicEventId,
            name: "Places",
            capacity: size,
            available: size,
          })),
        );
        await addStock(
          db,
          places.map((size, index) => ({
            offerId: added[index]!,
            musicEventId,
            stockPoolId: pools[options.shared ? 0 : index]!,
            capacity: size,
            available: size,
          })),
        );
        return added;
      }
      return {
        uuid: musicEventId,
        id: writeId("MusicEvent", musicEventId),
        offers: offerIds.map((id) => writeId("Offer", id)),
        /** What is left of each type, and of each pool. */
        async left() {
          return {
            types: await available("Stock", musicEventId),
            pools: await available("StockPool", musicEventId),
          };
        },
        /** Counters plus holds must always give the capacity again (RFC-002, section 6). */
        async mismatches() {
          const { rows } = await sql.query(
            `with held as (
               select i."stockId", sum(i.quantity)::int as quantity
               from "ReservationItem" i join "Reservation" r on r.id = i."reservationId"
               where r."reservationStatus" <> 'released' and not r."isTransfer" group by 1),
             perStock as (
               select s.*, coalesce(h.quantity, 0) as quantity
               from "Stock" s left join held h on h."stockId" = s.id
               where s."musicEventId" = $1)
             select 'type' as what, id from perStock where available + quantity <> capacity
             union all
             select 'pool', p.id from "StockPool" p
             join (select "stockPoolId", sum(quantity) as quantity from perStock group by 1) t
               on t."stockPoolId" = p.id
             where p.available + t.quantity <> p.capacity`,
            [musicEventId],
          );
          return rows;
        },
      };
    },

    place: (
      token: string | undefined,
      concert: { id: string; offers: string[] },
      quantities: number[],
      key: string = randomUUID(),
    ) =>
      ask("place", token, {
        input: {
          idempotencyKey: key,
          musicEventId: concert.id,
          orderedItem: quantities.flatMap((orderQuantity, index) =>
            orderQuantity === 0
              ? []
              : [{ offerId: concert.offers[index], orderQuantity }],
          ),
        },
      }),

    cancel: (token: string | undefined, orderId: string) =>
      ask("cancel", token, { input: { orderId } }),

    pay: (
      token: string | undefined,
      orderId: string,
      outcome = "succeed",
      email = "guest-7f3a@example.com",
    ) => ask("pay", token, { input: { orderId, outcome, email } }),

    resend: (token: string | undefined, orderId: string, email: string) =>
      ask("resend", token, { input: { orderId, email } }),

    /** Moves the end of every hold of this concert into the past, by so many minutes. */
    timeIsUp: (concert: { uuid: string }, minutesAgo = 0) =>
      sql.query(
        `update "Reservation" r set expires = now() - make_interval(mins => $2) from "Order" o
         where o.id = r."orderId" and o."musicEventId" = $1`,
        [concert.uuid, minutesAgo],
      ),

    async close() {
      server.close();
      await sql.end();
      await database.close();
      await fresh.drop();
    },
  };
}
