// Read one fiscal year of Utah's payroll (the name-free CSV fetch.ts caches) into the shared row
// shapes (lib/types.ts). Columns are found by header name; a missing column, a line of another
// entity or year, a category the adapter doesn't know, an amount that isn't a number or a line
// paying regular wages in the State's benefit pools stops the run. The cached file holds no names:
// the person numbers fetch.ts puts in their place stay in memory.
import { createReadStream, readFileSync } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import { earningsFromPayLines } from "../lib/aggregate.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { KEY_COLUMNS } from "../lib/transparent-utah.ts";
import { COMP_EARNED, NO_TITLE, POOLS, UT, UT_CAT1, UT_COLUMNS, utPayKind } from "./config.ts";
import { isOneOf, itemAt, must } from "../../../shared/must.ts";

/** One pay line, as read. */
export interface UtLine {
  /** The first line in the year's file with the same name (fetch.ts), never written out. */
  person: string;
  /** The name is withheld: the person key is agency, units and title (fetch.ts). */
  redacted: boolean;
  agency: string;
  division: string;
  /** org3, the unit below the division (kept for the notes only). */
  unit: string;
  title: string;
  /** cat3, the pay category as written. */
  category: string;
  cents: number;
}

export interface UtYearFile {
  year: number;
  lines: UtLine[];
  /** Every line's amount summed as written, and by category, in cents. */
  allCents: number;
  byCategory: Map<string, { lines: number; cents: number }>;
  /**
   * Pay lines (categories counted as wages) below zero: corrections. Compensatory time earned is
   * left out of the count: from fiscal 2020 the State books it and reverses it, netting to zero.
   */
  negativeLines: number;
  /** Lines with no title, counted under NO_TITLE. */
  noTitle: number;
}

const text = (s: string) => s.replace(/\s+/g, " ").trim();

async function* chunks(path: string): AsyncGenerator<string> {
  for await (const c of createReadStream(path, { encoding: "utf8" })) yield c as string;
}

/** An amount as the files write it (a JSON number: "5214.4400000000005", "-905.31"), to cents. */
export function utCents(s: string, where: string): number {
  if (!/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(s)) throw new Error(`${where}: not an amount: "${s}"`);
  return Math.round(Number(s) * 100);
}

export async function readUtFile(path: string, year: number): Promise<UtYearFile> {
  const out: UtYearFile = {
    year,
    lines: [],
    allCents: 0,
    byCategory: new Map(),
    negativeLines: 0,
    noTitle: 0,
  };
  let at: Record<string, number> | null = null;
  let n = 0;
  for await (const cells of csvRows(chunks(path))) {
    if (at === null) {
      const header = cells.map((c) => c.trim());
      const want = [...KEY_COLUMNS, ...UT_COLUMNS];
      if (header.join(",") !== want.join(","))
        throw new Error(`${year}: columns ${header.join(", ")}, not ${want.join(", ")}`);
      at = Object.fromEntries(header.map((h, i) => [h, i]));
      continue;
    }
    n++;
    const where = `${year} line ${n}`;
    if (cells.length !== Object.keys(at).length) throw new Error(`${where}: ${cells.length} cells`);
    const get = (k: string) => itemAt(cells, must(must(at, "at")[k], `at![${k}]`));
    if (get("entity_name") !== UT.entityName) throw new Error(`${where}: ${get("entity_name")}`);
    if (get("fiscal_year") !== String(year))
      throw new Error(`${where}: year ${get("fiscal_year")}`);
    const cat1 = get("cat1");
    if (!isOneOf(UT_CAT1, cat1)) throw new Error(`${where}: cat1 ${cat1}`);
    if (get("cat4") !== "") throw new Error(`${where}: cat4 ${get("cat4")}`);
    const category = text(get("cat3"));
    const cents = utCents(get("net_amount"), where);
    const title = text(get("title"));
    if (title === "") out.noTitle++;
    const agency = text(get("org1"));
    const division = text(get("org2"));
    if (agency === "" || division === "") throw new Error(`${where}: no department or unit`);
    out.allCents += cents;
    if (cents < 0 && utPayKind(category) && category !== COMP_EARNED) out.negativeLines++;
    const c = out.byCategory.get(category) ?? { lines: 0, cents: 0 };
    c.lines++;
    c.cents += cents;
    out.byCategory.set(category, c);
    out.lines.push({
      person: get("person"),
      redacted: get("redacted") === "1",
      agency,
      division,
      unit: text(get("org3")),
      title: title === "" ? NO_TITLE : title,
      category,
      cents,
    });
  }
  if (at === null) throw new Error(`${year}: empty file`);
  return out;
}

/** Transparent Utah's entity list (entity number, name, fiscal year), as cached. */
export function readEntities(path: string): { id: number; name: string; year: number }[] {
  const json = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (!Array.isArray(json)) throw new Error("The entity list is not an array");
  return json.map((e: Record<string, unknown>, i) => {
    if (
      typeof e.entity_id !== "number" ||
      typeof e.entity_name !== "string" ||
      typeof e.fiscal_year !== "number"
    )
      throw new Error(`Entity list item ${i}: ${JSON.stringify(e)}`);
    return { id: e.entity_id, name: e.entity_name, year: e.fiscal_year };
  });
}

export interface UtYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Distinct person keys in the year. */
  people: number;
  /** People paid regular pay above zero: the headcount. */
  held: number;
  /** People paid regular pay by two departments or more, and of them, those paid over $40,000 of
   * regular pay by each of two (most likely two people with the same name). */
  multiAgency: number;
  multiAgencyBoth40k: number;
  /** Withheld-name groups (department, units and title) that held a position, and their wages (cents). */
  redactedGroups: number;
  redactedCents: number;
  /** People paid wages but no regular pay (payouts after leaving), and what they were paid. */
  payoutOnly: number;
  payoutOnlyCents: number;
}

/**
 * One year's lines as positions and earnings. Wages follow the pay-type map (config.ts
 * UT_PAY_TYPES). A person held a position in the year when their regular pay nets to more than
 * zero; they get one position, the department, division and title that paid them the most regular pay
 * (the first in the file on a tie), so the shared rule's choice of a primary position has one to
 * pick. Everyone else (payouts only, benefits only, corrections) gets no position.
 */
export function utYearRows(file: UtYearFile): UtYearRows {
  const earnings = earningsFromPayLines(
    file.lines.map((l) => ({ person: l.person, payType: l.category, amount: l.cents / 100 })),
    utPayKind,
  );
  // Regular pay by person and by department, division and title, in cents.
  const slots = new Map<string, Map<string, { line: UtLine; cents: number }>>();
  for (const l of file.lines) {
    if (utPayKind(l.category) !== "regular") continue;
    if (l.agency === POOLS) throw new Error(`${file.year}: regular pay charged to ${POOLS}`);
    let m = slots.get(l.person);
    if (m === undefined) {
      m = new Map();
      slots.set(l.person, m);
    }
    const k = `${l.agency}\u0000${l.division}\u0000${l.title}`;
    const s = m.get(k) ?? { line: l, cents: 0 };
    s.cents += l.cents;
    m.set(k, s);
  }
  const out: UtYearRows = {
    positions: [],
    earnings,
    people: new Set(file.lines.map((l) => l.person)).size,
    held: 0,
    multiAgency: 0,
    multiAgencyBoth40k: 0,
    redactedGroups: 0,
    redactedCents: 0,
    payoutOnly: 0,
    payoutOnlyCents: 0,
  };
  const pay = new Map(earnings.map((e) => [e.person, e]));
  for (const [person, m] of slots) {
    const list = [...m.values()];
    if (list.reduce((s, x) => s + x.cents, 0) <= 0) continue;
    out.held++;
    const byAgency = new Map<string, number>();
    for (const x of list) byAgency.set(x.line.agency, (byAgency.get(x.line.agency) ?? 0) + x.cents);
    if (byAgency.size > 1) {
      out.multiAgency++;
      if ([...byAgency.values()].filter((c) => c > 4_000_000).length > 1) out.multiAgencyBoth40k++;
    }
    const best = list.reduce((a, b) => (b.cents > a.cents ? b : a));
    if (best.line.redacted) {
      out.redactedGroups++;
      const e = pay.get(person);
      out.redactedCents +=
        e === undefined ? 0 : Math.round((e.regular + e.overtime + e.other) * 100);
    }
    out.positions.push({
      person,
      active: true,
      agency: { code: null, name: best.line.agency },
      division: best.line.division,
      job: best.line.title,
      // No full- or part-time field and no appointment type (fields.schedule "none",
      // fields.temporary false): every position is "other" and none is temporary.
      schedule: "other",
      temporary: false,
      // No pay rate, annual salary or hire date is published.
      annualRate: null,
      fte: null,
      hired: null,
    });
  }
  const holding = new Set(out.positions.map((p) => p.person));
  for (const e of earnings) {
    const total = e.regular + e.overtime + e.other;
    if (holding.has(e.person) || total <= 0) continue;
    out.payoutOnly++;
    out.payoutOnlyCents += Math.round(total * 100);
  }
  return out;
}
