import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginCacheControl } from "@apollo/server/plugin/cacheControl";
import { ApolloServerPluginLandingPageDisabled } from "@apollo/server/plugin/disabled";
import { expressMiddleware } from "@as-integrations/express5";
import express from "express";
import { readFileSync } from "node:fs";
import { dateTime } from "./date-time.ts";
import type { Db } from "./database.ts";
import { formatError, requestError } from "./errors.ts";
import type { Resolvers } from "./generated/graphql.ts";
import { withReadableIds } from "./ids.ts";
import { onlyKnownQueries, type KnownQueries } from "./known-queries.ts";
import { catalogQueries } from "./modules/catalog/index.ts";
import { systemParts, type PartChecks } from "./system-parts.ts";

const typeDefs = readFileSync(
  new URL("../schema.graphql", import.meta.url),
  "utf8",
);

export async function createServer(options: {
  checks: PartChecks;
  db: Db;
  knownQueries: KnownQueries;
}) {
  const resolvers: Resolvers = withReadableIds(typeDefs, {
    DateTime: dateTime,
    Query: {
      systemParts: () => systemParts(options.checks),
      ...catalogQueries(options.db),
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
    express.json({ limit: "100kb" }),
    onlyKnownQueries(options.knownQueries),
    expressMiddleware(apollo),
  );
  app.use(requestError);
  return app;
}
