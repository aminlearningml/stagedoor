/** Only made-up addresses exist here, so everyone types just the part before this (RFC-002). */
export const addressEnding = "@example.com";

export const nameHint =
  "Use 1 to 64 letters, digits, dots, dashes, plus signs or underscores.";

/** Someone may type the whole address, such as one that we suggest. */
export const nameOf = (typed: string): string =>
  typed.toLowerCase().endsWith(addressEnding)
    ? typed.slice(0, -addressEnding.length)
    : typed;

/** The backend checks it too. This only saves a round trip. */
export const isName = (name: string): boolean =>
  /^[a-z0-9._+-]{1,64}$/i.test(name);
