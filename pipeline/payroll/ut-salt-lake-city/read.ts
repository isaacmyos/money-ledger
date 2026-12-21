// Read one fiscal year of Salt Lake City's payroll (the name-free CSV fetch.ts caches) into the
// shared row shapes (lib/types.ts). Columns are found by header name; a missing column, a line of
// another entity or year, a pay type the adapter doesn't know, an amount that isn't a number, a
// division where the City writes none, or one person key paid more than one person could be stops
// the run. The cached file holds no names: the person numbers fetch.ts puts in their place stay in
// memory.
import { createReadStream, readFileSync } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import { earningsFromPayLines } from "../lib/aggregate.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { KEY_COLUMNS } from "../lib/transparent-utah.ts";
import { OLD_WAGES, payTypeKey, SLC, SLC_COLUMNS, slcPayKind } from "./config.ts";
import { entryOf, firstOf, itemAt, must } from "../../../shared/must.ts";

/** One pay line, as read. */
export interface SlcLine {
  /** The first line in the year's file with the same name (fetch.ts), never written out. */
  person: string;
  /** The name is withheld: the person key is department and title (fetch.ts). */
  redacted: boolean;
  agency: string;
  title: string;
  /** cat2 and description, joined by "|" (config.ts SLC_PAY_TYPES). */
  type: string;
  cents: number;
}

export interface SlcYearFile {
  year: number;
  /** "types": fiscal 2024 on, pay types named; "single": one wage line, no split. */
  layout: "types" | "single";
  lines: SlcLine[];
  /** Every line's amount summed as written, and by pay type, in cents. */
  allCents: number;
  byType: Map<string, { lines: number; cents: number; agencies: Set<string> }>;
  /** Wage lines below zero: corrections, counted as written. */
  negativeLines: number;
  /** Titles written in more than one case, put under the spelling most lines use. */
  caseMerged: number;
}

const text = (s: string) => s.replace(/\s+/g, " ").trim();

async function* chunks(path: string): AsyncGenerator<string> {
  for await (const c of createReadStream(path, { encoding: "utf8" })) yield c as string;
}

/** An amount as the answers write it (a JSON number: "631.8000000000001", "-905.31"), to cents. */
export function slcCents(s: string, where: string): number {
  if (!/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(s)) throw new Error(`${where}: not an amount: "${s}"`);
  return Math.round(Number(s) * 100);
}

/** Is a line wages? Fiscal 2024 on by the pay-type map; before, the one "Salaries & Wages" line. */
export const isWage = (file: Pick<SlcYearFile, "layout">, type: string): boolean =>
  file.layout === "types" ? Boolean(slcPayKind(type)) : type === `${OLD_WAGES}|${OLD_WAGES}`;

export async function readSlcFile(path: string, year: number): Promise<SlcYearFile> {
  const out: SlcYearFile = {
    year,
    layout: "single",
    lines: [],
    allCents: 0,
    byType: new Map(),
    negativeLines: 0,
    caseMerged: 0,
  };
  let at: Record<string, number> | null = null;
  let n = 0;
  const cat1s = new Set<string>();
  for await (const cells of csvRows(chunks(path))) {
    if (at === null) {
      const header = cells.map((c) => c.trim());
      const want = [...KEY_COLUMNS, ...SLC_COLUMNS];
      if (header.join(",") !== want.join(","))
        throw new Error(`${year}: columns ${header.join(", ")}, not ${want.join(", ")}`);
      at = Object.fromEntries(header.map((h, i) => [h, i]));
      continue;
    }
    n++;
    const where = `${year} line ${n}`;
    if (cells.length !== Object.keys(at).length) throw new Error(`${where}: ${cells.length} cells`);
    const get = (k: string) => itemAt(cells, must(must(at, "at")[k], `at![${k}]`));
    if (get("entity_name") !== SLC.entityName) throw new Error(`${where}: ${get("entity_name")}`);
    if (get("fiscal_year") !== String(year))
      throw new Error(`${where}: year ${get("fiscal_year")}`);
    for (const k of ["org2", "org3", "org4", "cat3", "cat4"])
      if (get(k) !== "") throw new Error(`${where}: ${k} ${get(k)}`);
    cat1s.add(get("cat1"));
    const type = payTypeKey(text(get("cat2")), text(get("description")));
    const cents = slcCents(get("net_amount"), where);
    const agency = text(get("org1"));
    const title = text(get("title"));
    if (agency === "" || title === "") throw new Error(`${where}: no department or title`);
    out.allCents += cents;
    const c = out.byType.get(type) ?? { lines: 0, cents: 0, agencies: new Set<string>() };
    c.lines++;
    c.cents += cents;
    c.agencies.add(agency);
    out.byType.set(type, c);
    out.lines.push({
      person: get("person"),
      redacted: get("redacted") === "1",
      agency,
      title,
      type,
      cents,
    });
  }
  if (at === null) throw new Error(`${year}: empty file`);
  // The layout: fiscal 2024 on, "Personnel Services" with WAGES and BENEFITS; before,
  // "Personal Services" with one wage line.
  if (cat1s.size === 1 && cat1s.has("Personnel Services")) out.layout = "types";
  else if (!(cat1s.size === 1 && cat1s.has("Personal Services")))
    throw new Error(`${year}: categories ${[...cat1s].join(", ")}`);
  if ((out.layout === "types") !== year >= SLC.firstYear)
    throw new Error(`${year}: the ${out.layout} layout in a year that should have the other`);
  for (const l of out.lines) if (l.cents < 0 && isWage(out, l.type)) out.negativeLines++;
  // A title written in two cases ("Chief Of Police", "Chief of Police") is one title.
  const spellings = new Map<string, Map<string, number>>();
  for (const l of out.lines) {
    const k = l.title.toLowerCase();
    const m = spellings.get(k) ?? new Map<string, number>();
    m.set(l.title, (m.get(l.title) ?? 0) + 1);
    spellings.set(k, m);
  }
  const canonical = new Map<string, string>();
  for (const [k, m] of spellings) {
    const best = firstOf([...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])))[0];
    canonical.set(k, best);
    if (m.size > 1) out.caseMerged++;
  }
  for (const l of out.lines) l.title = entryOf(canonical, l.title.toLowerCase());
  return out;
}

/** Transparent Utah's entity list (entity number, name, fiscal year), as cached. */
export function readEntities(path: string): { id: number; name: string; year: number }[] {
  const json = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (!Array.isArray(json)) throw new Error("The entity list is not an array");
  return json
    .filter((e: Record<string, unknown>) => e.entity_id !== null && e.entity_id !== undefined)
    .map((e: Record<string, unknown>, i) => {
      if (
        typeof e.entity_id !== "number" ||
        typeof e.entity_name !== "string" ||
        typeof e.fiscal_year !== "number"
      )
        throw new Error(`Entity list item ${i}: ${JSON.stringify(e)}`);
      return { id: e.entity_id, name: e.entity_name, year: e.fiscal_year };
    });
}

export interface SlcYearRows {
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
  /** Withheld-name groups (department and title) that held a position, and their wages (cents). */
  redactedGroups: number;
  redactedCents: number;
  /**
   * About how many people the withheld-name groups hold: each group's wages over the average wages
   * of the named people counted in the same department and title. An estimate, for the notes only.
   */
  redactedEstimate: number;
  /** People paid wages but no regular pay, and what they were paid. */
  payoutOnly: number;
  payoutOnlyCents: number;
  /** The most any one named key was paid in the year (cents). */
  maxPersonCents: number;
}

/**
 * One year's lines (fiscal 2024 on) as positions and earnings. Wages follow the pay-type map
 * (config.ts SLC_PAY_TYPES). A person held a position in the year when their regular pay nets to
 * more than zero; they get one position, the department and title that paid them the most regular
 * pay (the first in the file on a tie). Everyone else (other pay only, benefits only,
 * corrections) gets no position.
 */
export function slcYearRows(file: SlcYearFile): SlcYearRows {
  if (file.layout !== "types") throw new Error(`${file.year}: no pay types in this layout`);
  const earnings = earningsFromPayLines(
    file.lines.map((l) => ({ person: l.person, payType: l.type, amount: l.cents / 100 })),
    slcPayKind,
  );
  const slots = new Map<string, Map<string, { line: SlcLine; cents: number }>>();
  for (const l of file.lines) {
    if (slcPayKind(l.type) !== "regular") continue;
    let m = slots.get(l.person);
    if (m === undefined) {
      m = new Map();
      slots.set(l.person, m);
    }
    const k = `${l.agency}\u0000${l.title}`;
    const s = m.get(k) ?? { line: l, cents: 0 };
    s.cents += l.cents;
    m.set(k, s);
  }
  const redactedPeople = new Set(file.lines.filter((l) => l.redacted).map((l) => l.person));
  const out: SlcYearRows = {
    positions: [],
    earnings,
    people: new Set(file.lines.map((l) => l.person)).size,
    held: 0,
    multiAgency: 0,
    multiAgencyBoth40k: 0,
    redactedGroups: 0,
    redactedCents: 0,
    redactedEstimate: 0,
    payoutOnly: 0,
    payoutOnlyCents: 0,
    maxPersonCents: 0,
  };
  const pay = new Map(earnings.map((e) => [e.person, e]));
  const totalCents = (person: string) => {
    const e = pay.get(person);
    return e === undefined ? 0 : Math.round((e.regular + e.overtime + e.other) * 100);
  };
  for (const e of earnings) {
    if (redactedPeople.has(e.person)) continue;
    const c = totalCents(e.person);
    if (c > out.maxPersonCents) out.maxPersonCents = c;
  }
  if (out.maxPersonCents > SLC.maxPersonWages * 100)
    throw new Error(
      `${file.year}: one named person key is paid $${(out.maxPersonCents / 100).toFixed(2)}, more than one person could be: a new placeholder name? (fetch.ts WITHHELD_NAMES)`,
    );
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
    if (redactedPeople.has(person)) {
      out.redactedGroups++;
      out.redactedCents += totalCents(person);
    }
    out.positions.push({
      person,
      active: true,
      agency: { code: null, name: best.line.agency },
      // The City's file has no level between the department and the title.
      division: null,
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
  // The estimate: named people's average wages by department and title.
  const named = new Map<string, { n: number; cents: number }>();
  const slotOf = (p: PositionRow) => `${p.agency.name}\u0000${p.job}`;
  for (const p of out.positions) {
    if (redactedPeople.has(p.person)) continue;
    const s = named.get(slotOf(p)) ?? { n: 0, cents: 0 };
    s.n++;
    s.cents += totalCents(p.person);
    named.set(slotOf(p), s);
  }
  for (const p of out.positions) {
    if (!redactedPeople.has(p.person)) continue;
    const s = named.get(slotOf(p));
    if (s === undefined || s.cents <= 0)
      throw new Error(`${file.year}: no named ${p.job} to compare`);
    out.redactedEstimate += totalCents(p.person) / (s.cents / s.n);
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

/** The older layout's year in brief, for the held-back note: people paid and wages. */
export function slcOldYear(file: SlcYearFile): { people: number; cents: number } {
  const byPerson = new Map<string, number>();
  let cents = 0;
  for (const l of file.lines) {
    if (!isWage(file, l.type)) continue;
    cents += l.cents;
    byPerson.set(l.person, (byPerson.get(l.person) ?? 0) + l.cents);
  }
  return { people: [...byPerson.values()].filter((c) => c > 0).length, cents };
}
