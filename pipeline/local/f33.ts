// Census's Annual Survey of School System Finances (F-33), the summary flat file elsec<yy>t.txt:
// one line per school system, comma-separated with quotes (2019's is tab-separated), amounts in
// thousands of dollars. Columns are found by header name; a missing one stops the run.
//
// IDs: 2012-2021 give IDCENSUS, the 14-digit Census ID ("24500100100000": Census's alphabetical
// state code, type 5, county area, unit, then zeros), the same scheme as the ASPEP files and the
// finance files before 2017. From 2022 they give STATE (FIPS), UNIT_TYPE and PID6, the last six
// digits of the 12-digit finance ID. NCESID, the Department of Education's district ID, is in
// every year.
import { parseCsv } from "../lib/csv.ts";
import { S, SCHOOL_ROW_LENGTH } from "../../schema/local.ts";
import { fipsFromCensusAlphaCode } from "../census/states.ts";

export interface SchoolSystem {
  /** FIPS state. */
  state: string;
  /** Census's type digit for the system: 5 an independent district; 1-3 part of a county, city
   *  or township government. */
  unitType: string;
  /** 14-digit ID (2012-2021), or null. */
  gid: string | null;
  /** 6-digit ID (2022 on), or null. */
  pid6: string | null;
  ncesId: string | null;
  name: string;
  /** A school row (schema/local.ts S), without its year filled in. */
  row: number[];
}

const COLUMNS = {
  enrollment: "ENROLL",
  revenue: "TOTALREV",
  federal: "TFEDREV",
  state: "TSTREV",
  local: "TLOCREV",
  spending: "TOTALEXP",
  current: "TCURSPND",
  salaries: "TSALWAGE",
  benefits: "TEMPBENE",
  capital: "TCAPOUT",
  debt: "DEBTOUT",
  perPupil: "PPCSTOT",
} as const satisfies Partial<Record<keyof typeof S, string>>;

function rowsOf(text: string): string[][] {
  const first = text.slice(0, text.indexOf("\n"));
  if (!first.includes("\t")) return parseCsv(text);
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l) => l.split("\t").map((c) => c.trim()));
}

export function parseF33(text: string, year: number): SchoolSystem[] {
  const [header, ...rows] = rowsOf(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  if (header === undefined) throw new Error(`F-33 ${year}: empty file`);
  const at = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`F-33 ${year}: no ${name} column`);
    return i;
  };
  const modern = header.includes("PID6");
  const idx = {
    gid: modern ? -1 : at("IDCENSUS"),
    state: modern ? at("FIPST") : -1,
    type: modern ? at("UNIT_TYPE") : -1,
    pid6: modern ? at("PID6") : -1,
    nces: at("NCESID"),
    name: at("NAME"),
    cols: Object.entries(COLUMNS).map(([k, c]) => [S[k as keyof typeof S], at(c)] as const),
  };
  return rows.map((r, n) => {
    const where = `F-33 ${year} line ${n + 2}`;
    const row = new Array<number>(SCHOOL_ROW_LENGTH).fill(0);
    row[S.year] = year;
    for (const [pos, i] of idx.cols) {
      const raw = (r[i] ?? "").trim();
      const v = raw === "" ? 0 : Number(raw);
      if (!Number.isInteger(v)) throw new Error(`${where}: ${header[i]} is "${raw}"`);
      row[pos] = v;
    }
    const nces = (r[idx.nces] ?? "").trim();
    let state: string;
    let unitType: string;
    let gid: string | null = null;
    let pid6: string | null = null;
    if (modern) {
      state = r[idx.state] ?? "";
      unitType = r[idx.type] ?? "";
      pid6 = r[idx.pid6] ?? "";
      if (!/^\d{6}$/.test(pid6)) throw new Error(`${where}: PID6 "${pid6}"`);
    } else {
      gid = r[idx.gid] ?? "";
      if (!/^\d{14}$/.test(gid)) throw new Error(`${where}: IDCENSUS "${gid}"`);
      state = fipsFromCensusAlphaCode(gid.slice(0, 2)) ?? "";
      unitType = gid.charAt(2);
    }
    if (!/^\d{2}$/.test(state) || !/^\d$/.test(unitType))
      throw new Error(`${where}: state "${state}", type "${unitType}"`);
    return {
      state,
      unitType,
      gid,
      pid6,
      ncesId: /^\d{7}$/.test(nces) ? nces : null,
      name: (r[idx.name] ?? "").trim(),
      row,
    };
  });
}
