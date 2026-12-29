// The backend accepts only queries that it knows, by their ID (ADR-006). So we send the ID of
// the query in the request, and not its text. apps/backend/local/list-queries.ts gives the
// backend the same IDs.
const { SHA256 } = require("crypto-js");

module.exports = function sendId(req) {
  const body = req.getBody();
  if (typeof body?.query !== "string") return;
  const query = body.query.replaceAll("\r\n", "\n").trim();
  // "raw" keeps it an object, so Bruno still fills in the {{variables}} afterwards.
  req.setBody(
    { id: SHA256(query).toString(), variables: body.variables },
    { raw: true },
  );
};
