import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginCacheControl } from "@apollo/server/plugin/cacheControl";
import { ApolloServerPluginLandingPageDisabled } from "@apollo/server/plugin/disabled";
import { expressMiddleware } from "@as-integrations/express5";
import express from "express";
import { readFileSync } from "node:fs";
import { onlyWithAppKey } from "./app-key.ts";
import { callerOf } from "./caller.ts";
import { dateTime } from "./date-time.ts";
import { demoAccounts } from "./demo/accounts.ts";
import type { Db } from "./database.ts";
import { findReady } from "./find-ready.ts";
import { emailReports } from "./email-reports.ts";
import type { EmailProvider } from "./email-simulator.ts";
import { formatError, requestError } from "./errors.ts";
import type { Resolvers } from "./generated/graphql.ts";
import { withReadableIds } from "./ids.ts";
import { onlyKnownQueries, type KnownQueries } from "./known-queries.ts";
import {
  billingChanges,
  billingQueries,
  currentSettings,
} from "./modules/billing/index.ts";
import {
  catalogChanges,
  catalogQueries,
  findOrganizerConcerts,
  type ChangeSoon,
} from "./modules/catalog/index.ts";
import {
  identityChanges,
  identityQueries,
  teamChanges,
  teamQueries,
} from "./modules/identity/index.ts";
import {
  inboxQueries,
  savePasswordReset,
  type SendSoon,
} from "./modules/notifications/index.ts";
import {
  addGuestOrders,
  codeFields,
  invitationChanges,
  invitationFields,
  invitationQueries,
  ticketFields,
  orderChanges,
  orderQueries,
  salesQueries,
  type RefundSoon,
} from "./modules/orders/index.ts";
import type { PaymentProvider } from "./payment-simulator.ts";
import { systemParts, type PartChecks } from "./system-parts.ts";

const typeDefs = readFileSync(
  new URL("../schema.graphql", import.meta.url),
  "utf8",
);

export async function createServer(options: {
  appKey: string;
  checks: PartChecks;
  db: Db;
  /** The accounts that every visitor may use. */
  demoLogins?: typeof demoAccounts;
  emails: EmailProvider;
  /** Signs the reports of the email simulator. */
  emailWebhookSecret: string;
  knownQueries: KnownQueries;
  payments: PaymentProvider;
  sendSoon: SendSoon;
  /** Asks the worker to send refunds now. */
  refundSoon: RefundSoon;
  /** Asks the worker to tell about a change of a concert. */
  changeSoon: ChangeSoon;
}) {
  const demoLogins = options.demoLogins ?? demoAccounts;
  const resolvers: Resolvers = withReadableIds(typeDefs, {
    DateTime: dateTime,
    OrganizerMusicEvent: {
      ...codeFields(options.db),
      ...invitationFields(options.db),
    },
    Ticket: ticketFields(options.db),
    Mutation: {
      ...identityChanges(options.db, {
        addGuestOrders,
        saveResetEmail: (transaction, request) =>
          savePasswordReset(transaction, options.sendSoon, request),
        demoLogins,
        siteLanguages: async () =>
          (await currentSettings(options.db)).languages,
      }),
      ...teamChanges(options.db),
      ...invitationChanges(options.db, options.sendSoon),
      ...catalogChanges(options.db, options.changeSoon),
      ...billingChanges(options.db),
      ...orderChanges(
        options.db,
        options.payments,
        options.sendSoon,
        options.refundSoon,
      ),
    },
    Query: {
      systemParts: () => systemParts(options.checks),
      ...catalogQueries(options.db),
      ...identityQueries(options.db, demoLogins),
      ...teamQueries(options.db),
      ...invitationQueries(options.db),
      ...orderQueries(options.db),
      ...salesQueries(options.db),
      ...billingQueries(options.db, {
        findReady,
        showConcerts: findOrganizerConcerts,
      }),
      ...inboxQueries(options.db, options.emails),
    },
  });
  const apollo = new ApolloServer({
    typeDefs,
    resolvers,
    formatError,
    introspection: false,
    includeStacktraceInErrorResponses: false,
    plugins: [
      ApolloServerPluginCacheControl(),
      ApolloServerPluginLandingPageDisabled(),
    ],
  });
  await apollo.start();

  const app = express();
  app.disable("x-powered-by");
  app.get("/health", (_request, response) => {
    response.send("ok");
  });
  app.use(
    "/graphql",
    onlyWithAppKey(options.appKey),
    express.json({ limit: "100kb" }),
    onlyKnownQueries(options.knownQueries),
    expressMiddleware(apollo, {
      context: async ({ req }) => callerOf(req),
    }),
  );
  // It needs no app key: the signature is the proof.
  app.post(
    "/webhooks/email",
    ...emailReports(options.db, options.emailWebhookSecret),
  );
  app.use(requestError);
  return app;
}
