// Figures in the words the tools' sentences use, matching the pages: "$82.2 billion", "fiscal
// 2024", "4.3%". Plain spaces and hyphens, so the number check (verify.ts) reads them as written.
import { money } from "../../ui/format.ts";
import type { Fig } from "../facts.ts";

const plain = (s: string): string => s.replace(/[\u00a0\u202f]/g, " ").replace(/\u2212/g, "-");

/** "$82.2 billion". */
export const dollars = (n: number): string => plain(money(n, { words: true }));

/** Every digit: "$52,340". */
export const exactDollars = (n: number): string => plain(money(n, { style: "exact" }));

/** A per-resident figure, in whole dollars: "$14,177". */
export const perResidentText = (n: number): string => exactDollars(Math.round(n));

/** One decimal: 4.25 -> 4.3. */
export const round1 = (n: number): number => Math.round(n * 10) / 10;

export const pctText = (n: number): string => `${round1(n)}%`;

export const fy = (y: number): string => `fiscal ${y}`;

export const countText = (n: number): string => n.toLocaleString("en-US");

/** A figure's amount, or null when it is a reason it has none. */
export const num = (f: Fig | undefined): number | null => (typeof f === "number" ? f : null);

/** A figure in words: its amount, or the reason it has none. */
export const figText = (f: Fig | undefined): string =>
  typeof f === "number" ? dollars(f) : (f ?? "not reported");

/** "Spending" from "spending". */
export const capitalized = (s: string): string => s.replace(/^./, (x) => x.toUpperCase());
