/** Parse a decimal string such as "-28620513919.81" into integer cents without float error. */
export function parseCents(text: string): number | null {
  if (text === "null" || text === "") return null;
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error(`Not a decimal amount: ${text}`);
  const [, sign, whole, fraction = ""] = match;
  const cents = Number(whole) * 100 + Math.round(Number(`0.${fraction.padEnd(2, "0")}`) * 100);
  return sign === "-" ? -cents : cents;
}

/** Whole dollars, rounding half away from zero. */
export function centsToDollars(cents: number): number {
  const dollars = Math.round(Math.abs(cents) / 100);
  return cents < 0 ? -dollars : dollars;
}

/** MSPD reports millions with many decimals; convert to whole dollars. */
export function millionsToDollars(text: string): number {
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error(`Not a number: ${text}`);
  return Math.round(value * 1_000_000);
}
