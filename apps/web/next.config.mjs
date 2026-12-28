import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));

export default {
  // Puts only what the server needs in one folder, for a small image.
  output: "standalone",
  outputFileTracingRoot: repo,
  turbopack: { root: repo },
  poweredByHeader: false,
};
