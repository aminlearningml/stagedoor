const currencies: Record<string, string> = { NL: "EUR", GB: "GBP", US: "USD" };

/** The currency of all prices at a venue in this country. */
export function currencyOf(addressCountry: string): string {
  const currency = currencies[addressCountry];
  if (!currency) throw new Error(`${addressCountry} has no currency yet`);
  return currency;
}
