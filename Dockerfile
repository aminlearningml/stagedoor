# One file for every program. Each has its own target, and they share the steps above it.
# The long fingerprint pins the exact image, so it can't change without a pull request.
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base
WORKDIR /app
ENV NPM_CONFIG_UPDATE_NOTIFIER=false

FROM base AS manifests
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json .npmrc ./
COPY apps/backend/package.json apps/backend/
COPY apps/web/package.json apps/web/
COPY apps/payment-simulator/package.json apps/payment-simulator/
COPY apps/email-simulator/package.json apps/email-simulator/

# A machine behind its own proxy can pass its certificate as the secret "ca". Others need nothing.
FROM manifests AS all-libraries
RUN --mount=type=secret,id=ca \
  if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci

FROM manifests AS production-libraries
RUN --mount=type=secret,id=ca \
  if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci --omit=dev \
    --workspace apps/backend --workspace apps/payment-simulator --workspace apps/email-simulator

FROM all-libraries AS source
COPY . .
RUN npm run generate

# Everything that the checks need.
FROM source AS test

FROM base AS production
ENV NODE_ENV=production
COPY --from=production-libraries /app ./
USER node

FROM production AS backend
COPY apps/backend/schema.graphql apps/backend/
COPY apps/backend/src apps/backend/src
COPY apps/backend/migrations apps/backend/migrations
# The only queries it accepts are the ones the web app was built with.
COPY --from=source /app/apps/web/generated/persisted-documents.json apps/backend/known-queries.json
ENV KNOWN_QUERIES_FILE=apps/backend/known-queries.json
CMD ["node", "apps/backend/src/main.ts"]

FROM source AS web-build
RUN npm run build --workspace apps/web

# Next.js puts the server and the libraries it needs in one folder.
FROM base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0
COPY --from=web-build /app/apps/web/.next/standalone ./
COPY --from=web-build /app/apps/web/.next/static apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]

FROM production AS payment-simulator
# Here it keeps what it did, on a volume.
USER root
RUN install --directory --owner=node /data
USER node
ENV PAYMENTS_FILE=/data/payments
COPY apps/payment-simulator/src apps/payment-simulator/src
CMD ["node", "apps/payment-simulator/src/main.ts"]

FROM production AS email-simulator
# Here it keeps its emails, on a volume.
USER root
RUN install --directory --owner=node /data
USER node
ENV EMAILS_FILE=/data/emails
COPY apps/email-simulator/src apps/email-simulator/src
CMD ["node", "apps/email-simulator/src/main.ts"]

# Runs the Bruno collection in the checks. Its libraries stay out of the programs.
FROM base AS bruno
COPY checks/bruno/package.json checks/bruno/package-lock.json ./
RUN --mount=type=secret,id=ca \
  if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
  npm ci --ignore-scripts
COPY checks/bruno/run.sh ./
COPY bruno collection
USER node
CMD ["./run.sh"]
