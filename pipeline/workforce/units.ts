// The ASPEP Individual Unit Files: <yy>empid (one line per government) and <yy>empst (one line
// per government and function line). Both are fixed width; positions are from each year's
// "ASPEP Individual Unit File Tech Doc.pdf" inside the zip. All payroll is "31-day monthly
// equivalent values for the month of March".
//
// The 14-character ID is the same scheme in every year: Census's alphabetical state code (01-51,
// DC is 09), type (0 state, 1 county, 2 municipality, 3 township, 4 special district, 5 school
// district), county (3), unit (3), supplement (3) and sub code (2). It is the ID the finance files
// used before 2017 ("Fin_GID"). From 2021 the files add a 6-digit "new individual unit ID", which is
// the last six digits of the 12-character ID in the finance files from 2017 on ("Fin_PID").
//
// Data lines:
// - 2012-2018 (94 characters): ID, item (18-20), full-time employees (21-30) and flag (32),
//   full-time payroll (33-44) and flag (46), part-time employees (47-56) and flag (58), part-time
//   payroll (59-70) and flag (72), part-time hours (73-82) and flag (84), full-time equivalent (85-94).
// - 2019-2020 (72): the same through part-time payroll; Census stopped collecting part-time hours.
// - 2021 on (80): as 2019, plus the new ID (75-80).
// Directory lines (2012-2020: 206 characters; 2021 on: 213): name (15-78), county name (80-109),
// FIPS state (110-111) and county (112-114), population (126-134) and its year (135-136), and from
// 2021 the new ID (208-213).
import { wholeNumber, type LineFigures } from "./figures.ts";

export interface Unit {
  id: string;
  name: string;
  countyName: string;
  fipsState: string;
  fipsCounty: string;
  /** The population Census lists for a state, county, municipality or township, and its year. */
  population: { count: number; year: number } | null;
  /** From 2021 on. */
  newId: string | null;
}

export interface UnitLine extends LineFigures {
  /** Census data flags for full-time employees, full-time payroll, part-time employees, part-time payroll. */
  flags: [string, string, string, string];
}

/** Unit ID -> item code -> line. */
export type UnitLines = Map<string, Map<string, UnitLine>>;

const hasNewId = (year: number) => year >= 2021;
const hasFte = (year: number) => year <= 2018;

export function parseUnitDirectory(text: string, year: number): Map<string, Unit> {
  const out = new Map<string, Unit>();
  text.split(/\r?\n/).forEach((text, index) => {
    if (text.trim() === "") return;
    const where = `${year} empid line ${index + 1}`;
    // The 2015 directory wraps the two lines whose names contain a comma in double quotes.
    const raw = /^".*"$/.test(text) ? text.slice(1, -1) : text;
    const line = raw.padEnd(213);
    const id = line.slice(0, 14);
    if (!/^\d{14}$/.test(id)) throw new Error(`${where}: bad ID "${id}"`);
    const pop = line.slice(125, 134).trim();
    const popYear = line.slice(134, 136).trim();
    const newId = hasNewId(year) ? line.slice(207, 213) : null;
    if (newId !== null && !/^\d{6}$/.test(newId))
      throw new Error(`${where}: bad new ID "${newId}"`);
    if (out.has(id)) throw new Error(`${where}: ${id} is listed twice`);
    out.set(id, {
      id,
      name: line.slice(14, 78).trim(),
      countyName: line.slice(79, 109).trim(),
      fipsState: line.slice(109, 111),
      fipsCounty: line.slice(111, 114),
      population:
        /^\d+$/.test(pop) && /^\d{2}$/.test(popYear)
          ? { count: Number(pop), year: 2000 + Number(popYear) }
          : null,
      newId,
    });
  });
  return out;
}

/**
 * Lines for the units `wanted` selects. Every line is still checked, so a malformed file fails
 * whichever units it holds.
 */
export function parseUnitLines(
  text: string,
  year: number,
  wanted: (id: string) => boolean,
): UnitLines {
  const out: UnitLines = new Map();
  const length = hasFte(year) ? 94 : hasNewId(year) ? 80 : 72;
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === "") return;
    const where = `${year} empst line ${index + 1}`;
    if (raw.length !== length) throw new Error(`${where}: ${raw.length} characters, not ${length}`);
    const id = raw.slice(0, 14);
    const item = raw.slice(17, 20);
    if (!/^\d{14}$/.test(id) || !/^\d{3}$/.test(item) || raw.slice(14, 17) !== "   ") {
      throw new Error(`${where}: bad ID or item: ${raw}`);
    }
    const flag = (at: number) => raw.charAt(at).trim();
    const flags: UnitLine["flags"] = [flag(31), flag(45), flag(57), flag(71)];
    if (flags.some((f) => !/^[A-Z]?$/.test(f))) throw new Error(`${where}: bad flags: ${raw}`);
    const n = (a: number, b: number, what: string) =>
      wholeNumber(raw.slice(a, b), `${where} ${what}`);
    const line: UnitLine = {
      fullTimeEmployees: n(20, 30, "full-time employees"),
      fullTimeMarchPayroll: n(32, 44, "full-time payroll"),
      partTimeEmployees: n(46, 56, "part-time employees"),
      partTimeMarchPayroll: n(58, 70, "part-time payroll"),
      fullTimeEquivalent: hasFte(year) ? n(84, 94, "full-time equivalent") : null,
      flags,
    };
    if (!wanted(id)) return;
    const items = out.get(id) ?? new Map<string, UnitLine>();
    if (items.has(item)) throw new Error(`${where}: item ${item} is listed twice for ${id}`);
    items.set(item, line);
    out.set(id, items);
  });
  return out;
}

/**
 * Census's imputed data flags (2024 technical documentation, section 2.4.2): A, B, D, G, J, P, Q
 * and X. Every other flag is reported or an analyst's correction of reported data. The 2012 and
 * 2013 files also use I, which their documentation doesn't define; it is counted as imputed, as I
 * is in Census's finance files and "II" ("data imputed") is in the 2014-2016 directories.
 */
export const IMPUTED_FLAGS: ReadonlySet<string> = new Set([
  "A",
  "B",
  "D",
  "G",
  "I",
  "J",
  "P",
  "Q",
  "X",
]);

/** The state government's unit ID in the files: "<alphabetical state code>000000000000". */
export const stateUnitId = (alphaCode: string): string => `${alphaCode}000000000000`;
