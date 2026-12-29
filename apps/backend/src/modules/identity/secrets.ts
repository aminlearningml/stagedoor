import { createHash, randomBytes } from "node:crypto";

export const newSecret = (): string => randomBytes(32).toString("base64url");

/** What we keep of a secret. It is long and random, so it needs no slow hash as a password does. */
export const hashOf = (secret: string): string =>
  createHash("sha256").update(secret).digest("hex");
