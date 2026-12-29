import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2id = promisify(argon2).bind(null, "argon2id");

// The minimum of OWASP (RFC-004, section 6). Every hash carries its own settings, so these can
// go up later without ending the passwords that exist.
const settings = { memory: 19_456, passes: 2, parallelism: 1 };
const saltLength = 16;
const hashLength = 32;

/** What we keep of a password, in the usual format: $argon2id$v=19$m=…,t=…,p=…$salt$hash */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const hash = await argon2id({
    ...settings,
    message: password,
    nonce: salt,
    tagLength: hashLength,
  });
  return write(salt, hash);
}

export async function isPassword(
  password: string,
  kept: string,
): Promise<boolean> {
  const parts =
    /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w+/]+)\$([\w+/]+)$/.exec(
      kept,
    );
  if (!parts) throw new Error("A saved password hash can't be read");
  const [memory, passes, parallelism] = parts.slice(1, 4).map(Number) as [
    number,
    number,
    number,
  ];
  const expected = Buffer.from(parts[5]!, "base64");
  const hash = await argon2id({
    memory,
    passes,
    parallelism,
    message: password,
    nonce: Buffer.from(parts[4]!, "base64"),
    tagLength: expected.length,
  });
  return timingSafeEqual(hash, expected);
}

const text = (bytes: Buffer) => bytes.toString("base64").replaceAll("=", "");

const write = (salt: Buffer, hash: Buffer): string =>
  `$argon2id$v=19$m=${settings.memory},t=${settings.passes},p=${settings.parallelism}$${text(salt)}$${text(hash)}`;

/** Costs as much to check as a real one, and no password has it. */
export const hashOfNobody = write(
  Buffer.alloc(saltLength),
  Buffer.alloc(hashLength),
);
