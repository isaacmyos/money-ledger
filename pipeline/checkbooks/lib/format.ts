// Money in words for reconciliation notes and run logs. Amounts are cents, as the ledgers sum them.

/** Whole dollars, signed: -123456 cents is "-$1,235". */
export const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;

/** Millions of dollars to one decimal, signed: 123456789 cents is "$1.2 million". */
export const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;
