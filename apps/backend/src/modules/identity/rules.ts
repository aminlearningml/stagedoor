// What a name, an address, a password and a reason must be (RFC-005, section 6).
import { wrongField } from "../../errors.ts";

/** Line breaks, control characters, halves of a character, and marks that turn text around. */
const notAllowed = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u;

/** By characters as people count them, so 60 emoji fit in 60. */
const lengthOf = (text: string): number => Array.from(text).length;

/** A line of text, without spaces around it. */
export function checkText(
  field: string,
  text: string,
  { min, max }: { min: number; max: number },
): string {
  const trimmed = text.trim();
  const length = lengthOf(trimmed);
  if (length < min || length > max || notAllowed.test(trimmed))
    throw wrongField(
      field,
      `Use ${min} to ${max} characters, without line breaks`,
    );
  return trimmed;
}

/** Only made-up addresses, so we never send anything to a real inbox. */
export const isMadeUpEmail = (email: string): boolean =>
  /^[a-z0-9._+-]{1,64}@example\.com$/i.test(email);

export function checkEmail(email: string): void {
  if (!isMadeUpEmail(email))
    throw wrongField("email", "Use an address that ends in @example.com");
}

export const longestPassword = 128;

export function checkPassword(
  field: string,
  password: string,
  forbidden: readonly string[],
): void {
  const length = lengthOf(password);
  if (length < 15 || length > longestPassword)
    throw wrongField(field, `Use 15 to ${longestPassword} characters`);
  if (new Set(password).size < 5)
    throw wrongField(field, "Use at least 5 different characters");
  const lower = password.toLowerCase();
  if (forbidden.some((one) => one.toLowerCase() === lower))
    throw wrongField(
      field,
      "Don't use your name, your address or a demo password",
    );
}
