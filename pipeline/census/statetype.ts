// Parse <yy>statetypepu.txt: Census estimates by state, level of government and item code.
// Fixed width (from the technical documentation in each zip):
//   1-2 state code, 3 level of estimate (1 state and local, 2 state, 3 local, ...),
//   5-7 item code, 9-20 amount in thousands of dollars, 23-32 CV, 34-35 survey year.
import { fipsFromCensusAlphaCode, STATES } from "./states.ts";
import type { CensusScope } from "./mapping.ts";
import type { StateCodeScheme } from "./years.ts";

export const LEVEL_OF_SCOPE: Record<CensusScope, string> = {
  state_and_local: "1",
  state_government: "2",
};

/** "fips|level" -> item code -> amount in thousands */
export type ItemTable = Map<string, Map<string, number>>;

export const itemKey = (fips: string, scope: CensusScope) => `${fips}|${LEVEL_OF_SCOPE[scope]}`;

const KNOWN_FIPS = new Set(["00", ...STATES.map((s) => s.fips)]);

export function parseStateType(text: string, year: number, scheme: StateCodeScheme): ItemTable {
  const table: ItemTable = new Map();
  const yy = String(year).slice(2);
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === "") return;
    // Fixed positions, not whitespace: the CV field is sometimes blank.
    const code = line.slice(0, 2);
    const level = line.slice(2, 3);
    const item = line.slice(4, 7);
    const amount = line.slice(8, 20).trim();
    const survey = line.slice(33, 35);
    if (
      !/^\d{2}$/.test(code) ||
      !/^\d$/.test(level) ||
      !/^[0-9A-Z]{3}$/.test(item) ||
      !/^-?\d+$/.test(amount)
    ) {
      throw new Error(`statetypepu ${year} line ${index + 1} is malformed: ${line}`);
    }
    if (survey !== yy) throw new Error(`statetypepu ${year} line ${index + 1} is for 20${survey}`);
    const fips = scheme === "census_alpha" ? fipsFromCensusAlphaCode(code) : code;
    if (!fips || !KNOWN_FIPS.has(fips)) throw new Error(`Unknown state code ${code} in ${year}`);
    const key = `${fips}|${level}`;
    const items = table.get(key) ?? new Map<string, number>();
    if (items.has(item)) throw new Error(`Duplicate ${item} for ${key} in ${year}`);
    items.set(item, Number.parseInt(amount, 10));
    table.set(key, items);
  });
  return table;
}
