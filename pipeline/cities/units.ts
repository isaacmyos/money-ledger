// Parse the Census Individual Unit File: the directory of governments (Fin_PID_<year>.txt) and
// the item amounts for each government (<year>FinEstDAT_*.txt). Both are fixed width; the layouts
// are in "<year> S&L Public Use Files Technical Documentation.pdf" inside each year's zip.
//
// Government ID (12 characters): state FIPS (2), type (1: 0 state, 1 county, 2 city, 3 township,
// 4 special district, 5 school district), Census county-area code (3), unit number (6).

export const CITY_TYPE = "2";
export const COUNTY_TYPE = "1";

export interface Government {
  id: string;
  name: string;
  /** "<state FIPS><Census county-area code>": shared by every government in the county area. */
  countyArea: string;
  /** Census's FIPS code for the government's place; "99" + FIPS county for counties. */
  fipsPlace: string;
  /** Month and day the fiscal year ends, as Census lists them; null where Census leaves it blank. */
  fiscalYearEnd: { month: number; day: number } | null;
}

const typeOf = (id: string) => id[2]!;

export function parseDirectory(text: string, surveyYear: number): Map<string, Government> {
  const yy = String(surveyYear).slice(2);
  const out = new Map<string, Government>();
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === "") return;
    const line = raw.padEnd(146);
    const id = line.slice(0, 12);
    // The 2022 directory has one ID with every other field blank; it names no government.
    if (/^\d{12}$/.test(id) && line.slice(12).trim() === "") return;
    const fy = line.slice(140, 144);
    const survey = line.slice(144, 146);
    if (!/^\d{12}$/.test(id) || !/^(\d{4}| {4})$/.test(fy) || survey !== yy) {
      throw new Error(`Fin_PID_${surveyYear} line ${index + 1} is malformed: ${raw}`);
    }
    if (out.has(id)) throw new Error(`Fin_PID_${surveyYear} lists ${id} twice`);
    const month = Number(fy.slice(0, 2));
    const day = Number(fy.slice(2, 4));
    const blank = fy.trim() === "";
    if (!blank && (month < 1 || month > 12 || day < 1 || day > 31)) {
      throw new Error(`Fin_PID_${surveyYear} ${id} has fiscal year end ${fy}`);
    }
    out.set(id, {
      id,
      name: line.slice(12, 76).trim(),
      countyArea: id.slice(0, 2) + id.slice(3, 6),
      fipsPlace: line.slice(111, 116).trim(),
      fiscalYearEnd: blank ? null : { month, day },
    });
  });
  return out;
}

export const isCity = (g: Government) => typeOf(g.id) === CITY_TYPE;
export const isCounty = (g: Government) => typeOf(g.id) === COUNTY_TYPE;

export interface UnitItem {
  /** Thousands of dollars. */
  amount: number;
  /** Census's data flag: R reported, I imputed, S alternative source, A analyst correction. */
  flag: string;
}

/** government ID -> item code -> amount */
export type UnitItems = Map<string, Map<string, UnitItem>>;

/**
 * Items for the governments in `wanted`. Every line is still checked, so a malformed file fails
 * whichever governments it holds. Positions: ID 1-12, item 13-15, amount 16-27 (thousands of
 * dollars), year 28-31, flag 32-33.
 */
export function parseUnitItems(text: string, surveyYear: number, wanted: ReadonlySet<string>) {
  const out: UnitItems = new Map();
  const year = String(surveyYear);
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === "") return;
    const id = raw.slice(0, 12);
    const code = raw.slice(12, 15);
    const amount = raw.slice(15, 27).trim();
    const flag = raw.slice(31, 33).trim();
    const ok =
      /^\d{12}$/.test(id) &&
      /^[0-9A-Z]{3}$/.test(code) &&
      /^-?\d+$/.test(amount) &&
      raw.slice(27, 31) === year &&
      /^[A-Z]?$/.test(flag) &&
      raw.length <= 33;
    if (!ok) throw new Error(`${year} unit file line ${index + 1} is malformed: ${raw}`);
    if (!wanted.has(id)) return;
    const items = out.get(id) ?? new Map<string, UnitItem>();
    if (items.has(code)) throw new Error(`${year} unit file lists ${code} twice for ${id}`);
    items.set(code, { amount: Number.parseInt(amount, 10), flag });
    out.set(id, items);
  });
  return out;
}

/** The year a fiscal year ends, for a survey year: Census's survey year Y covers fiscal years
 *  ending July 1 of Y-1 through June 30 of Y (2024 methodology, "Reference period"). */
export function fiscalYearEnding(surveyYear: number, endMonth: number): number {
  return endMonth <= 6 ? surveyYear : surveyYear - 1;
}
