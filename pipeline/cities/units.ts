// Parse the Census Individual Unit File: the directory of governments and the item amounts for
// each government. Both are fixed width; the layouts are in "<year> S&L Public Use Files Technical
// Documentation.pdf" inside each year's zip. There are two layouts:
//
// - 2017 on: Fin_PID_<year>.txt (146 characters) and <year>FinEstDAT_*.txt (32 or 33). The
//   12-character ID is FIPS state (2), type (1), FIPS county or county-type area (3), unit (6).
// - 2012-2016: Fin_GID_<year>.txt (153 characters) and <year>FinEstDAT_*.txt (34). The
//   14-character ID numbers the states 01-51 alphabetically (Census's own codes, not FIPS: Hawaii
//   is 12, not 15), then type (1), Census county-area code (3), unit (3) and "00000"; the FIPS
//   state, county and place codes are separate fields. So the same government has a different ID
//   before and after 2017, and a government can't be followed across years by its ID alone.
//
// Type (third character of either ID): 0 state, 1 county, 2 city, 3 township, 4 special district,
// 5 school district.
import { CENSUS_YEARS } from "../census/years.ts";

export const CITY_TYPE = "2";
export const COUNTY_TYPE = "1";

export interface Government {
  id: string;
  name: string;
  /** FIPS state code, from the ID (2017 on) or its own field (2012-2016). */
  fipsState: string;
  /** "<state code><Census county-area code>": shared by every government in the county area. */
  countyArea: string;
  /** The county Census names for the government. */
  countyName: string;
  /** Census's FIPS code for the government's place; "99" + FIPS county for counties. */
  fipsPlace: string;
  /** The population Census lists for the government, and the year it is for; null if blank. */
  population: { count: number; year: number } | null;
  /** Month and day the fiscal year ends, as Census lists them; null where Census leaves it blank. */
  fiscalYearEnd: { month: number; day: number } | null;
}

interface Layout {
  /** The directory file's name inside the zip. */
  directoryFile: RegExp;
  idLength: number;
  lineLength: number;
  name: [number, number];
  county: [number, number];
  /** FIPS state; null where it is the ID's first two characters. */
  state: [number, number] | null;
  place: [number, number];
  population: [number, number];
  populationYear: [number, number];
  fiscalYearEnd: [number, number];
  survey: [number, number];
}

// Zero-based [start, end) positions, from each year's technical documentation (record layout).
const GID: Layout = {
  directoryFile: /^Fin_GID_\d{4}\.txt$/,
  idLength: 14,
  lineLength: 153,
  name: [14, 78],
  county: [78, 113],
  state: [113, 115],
  place: [118, 123],
  population: [123, 132],
  populationYear: [132, 134],
  fiscalYearEnd: [147, 151],
  survey: [151, 153],
};
const PID: Layout = {
  directoryFile: /^Fin_PID_\d{4}\.txt$/,
  idLength: 12,
  lineLength: 146,
  name: [12, 76],
  county: [76, 111],
  state: null,
  place: [111, 116],
  population: [116, 125],
  populationYear: [125, 127],
  fiscalYearEnd: [140, 144],
  survey: [144, 146],
};

/** The file layout for a survey year: Census switched to FIPS-based IDs with 2017. */
export function layoutFor(surveyYear: number): Layout {
  const y = CENSUS_YEARS.find((c) => c.year === surveyYear);
  if (!y) throw new Error(`No Census Individual Unit File is configured for ${surveyYear}`);
  return y.stateCodes === "census_alpha" ? GID : PID;
}

const typeOf = (id: string) => id[2]!;

/**
 * Directory lines Census published with a broken ID, skipped rather than guessed at. Each names a
 * government with no items in that year's item file, so nothing is lost.
 */
const BROKEN_DIRECTORY_IDS: Record<number, readonly string[]> = {
  // WSU Campus of Applied Sciences and Technology (Sedgwick County, Kansas), a school district:
  // 205173224962 in 2017, printed without its type digit in 2018 and 2019.
  2018: ["20173224962W"],
  2019: ["20173224962W"],
};

export function parseDirectory(text: string, surveyYear: number): Map<string, Government> {
  const layout = layoutFor(surveyYear);
  const name = layout === GID ? "GID" : "PID";
  const yy = String(surveyYear).slice(2);
  const idPattern = new RegExp(`^\\d{${layout.idLength}}$`);
  const out = new Map<string, Government>();
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === "") return;
    const line = raw.padEnd(layout.lineLength);
    const at = ([a, b]: [number, number]) => line.slice(a, b);
    const id = line.slice(0, layout.idLength);
    if (BROKEN_DIRECTORY_IDS[surveyYear]?.includes(id)) return;
    // The 2022 directory has one ID with every other field blank; it names no government.
    if (idPattern.test(id) && line.slice(layout.idLength).trim() === "") return;
    const fy = at(layout.fiscalYearEnd);
    const fipsState = layout.state ? at(layout.state) : id.slice(0, 2);
    const pop = at(layout.population).trim();
    const popYear = at(layout.populationYear).trim();
    if (
      !idPattern.test(id) ||
      !/^\d{2}$/.test(fipsState) ||
      !/^(\d{4}| {4})$/.test(fy) ||
      !/^\d*$/.test(pop) ||
      !/^(\d{2})?$/.test(popYear) ||
      at(layout.survey) !== yy
    ) {
      throw new Error(`Fin_${name}_${surveyYear} line ${index + 1} is malformed: ${raw}`);
    }
    if (out.has(id)) throw new Error(`Fin_${name}_${surveyYear} lists ${id} twice`);
    const month = Number(fy.slice(0, 2));
    const day = Number(fy.slice(2, 4));
    const blank = fy.trim() === "";
    if (!blank && (month < 1 || month > 12 || day < 1 || day > 31)) {
      throw new Error(`Fin_${name}_${surveyYear} ${id} has fiscal year end ${fy}`);
    }
    out.set(id, {
      id,
      name: at(layout.name).trim(),
      fipsState,
      countyArea: id.slice(0, 2) + id.slice(3, 6),
      countyName: at(layout.county).trim(),
      fipsPlace: at(layout.place).trim(),
      population:
        pop === "" || popYear === "" ? null : { count: Number(pop), year: 2000 + Number(popYear) },
      fiscalYearEnd: blank ? null : { month, day },
    });
  });
  return out;
}

/** The directory file's name pattern inside a survey year's zip. */
export const directoryFileFor = (surveyYear: number): RegExp => layoutFor(surveyYear).directoryFile;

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
 * whichever governments it holds. After the ID (12 or 14 characters, by layout): item (3), amount
 * (12, thousands of dollars), year (4), flag (1, sometimes 2).
 */
export function parseUnitItems(text: string, surveyYear: number, wanted: ReadonlySet<string>) {
  const out: UnitItems = new Map();
  const year = String(surveyYear);
  const w = layoutFor(surveyYear).idLength;
  const idPattern = new RegExp(`^\\d{${w}}$`);
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === "") return;
    const id = raw.slice(0, w);
    const code = raw.slice(w, w + 3);
    const amount = raw.slice(w + 3, w + 15).trim();
    const flag = raw.slice(w + 19, w + 21).trim();
    const ok =
      idPattern.test(id) &&
      /^[0-9A-Z]{3}$/.test(code) &&
      /^-?\d+$/.test(amount) &&
      raw.slice(w + 15, w + 19) === year &&
      /^[A-Z]?$/.test(flag) &&
      raw.length <= w + 21;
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
