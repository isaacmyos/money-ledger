// Texas: the layout reader for the Comptroller's Tax Exemptions and Tax Incidence report. Its ten
// exemption tables come out of pdftotext -layout with a column of Tax Code sections, a column of
// names and six year columns, and with three habits a line-by-line reader must undo:
//
// - a long name wraps around its figures: the first part sits on the line above the section and the
//   figures, the rest on the line below ("Optional subtraction of $1 million ... determi-" /
//   "171.101(a)(1)(B)(i)  13.6 ..." / "nation of taxable margin");
// - a long section wraps too ("171.052 and" / "171.0525", "11.251," / "11.437");
// - a section with parts prints its name without figures, then its parts, then often
//   "Total for ..." (Table 2's "151.308 Items taxed by other law").
//
// Rows are rebuilt from those rules, and every table's own subtotals and totals are checked
// against them in place.ts, so a misread line stops the run rather than reaching the page.
import type { TaxBreakCell } from "../../../schema/tax-breaks.ts";
import { scaledDollars } from "../lib/cells.ts";
import { capture, firstOf, itemAt, lastOf } from "../../../shared/must.ts";

export const YEARS = 6;
const MILLION = 1_000_000;
const CELL = String.raw`(?:\$\s*)?(?:-?\d[\d,]*(?:\.\d+)?|\*\*?|cbe|-)`;
const TAIL = new RegExp(String.raw`^(.*?)((?:\s+${CELL}){${YEARS}})\s*$`);
const HEADER = /\b2025\s+2026\s+2027\s+2028\s+2029\s+2030\s*$/;

/** The report's marks: "*" negligible, "**" counted in another line, "cbe" cannot be estimated. */
export function txCell(text: string, where: string): TaxBreakCell {
  const t = text.replace(/\s+/g, "");
  if (t === "*") return "small";
  if (t === "**") return "incl";
  if (t === "cbe") return "na";
  // A dash, which the report doesn't explain (Table 10, Section 23.231, 2027 to 2030).
  if (t === "-") return "na";
  const n = scaledDollars(t, MILLION);
  if (n === null) throw new Error(`${where}: not a figure: "${text}"`);
  return n;
}

const cellsIn = (tail: string, raw: string): string[] => {
  const cells = [...tail.matchAll(new RegExp(String.raw`(?<=\s|^)${CELL}(?=\s|$)`, "g"))].map((c) =>
    c[0].replace(/\s+/g, ""),
  );
  if (cells.length !== YEARS) throw new Error(`${cells.length} figures in: ${raw}`);
  return cells;
};

export interface Line {
  ref: string;
  name: string;
  /** Column where the name starts, for sub-headings ("Residence Homesteads:"). */
  nameCol: number;
  cells: string[] | null;
  /** "Included with" (Table 6): the line's figures are counted in another line's. */
  included: boolean;
}

/** Split one line of a table's body into section, name and figures. */
export function splitLine(raw: string, refCol: number, hasRef: boolean): Line {
  let text = raw.replace(/\s+$/, "");
  let included = false;
  // Table 6: "Included with" spans the year columns, its target on the next line.
  if (/\s{2,}Included with$/.test(text)) {
    included = true;
    text = text.replace(/\s{2,}Included with$/, "");
  }
  text = text.replace(/\s{2,}IRC 501\(c\)\(\d+\)$/, "");
  let cells: string[] | null = null;
  const m = TAIL.exec(text);
  if (m && /\S/.test(capture(m, 1))) {
    cells = cellsIn(capture(m, 2), raw);
    text = capture(m, 1);
  } else if (m) {
    cells = cellsIn(capture(m, 2), raw);
    text = "";
  }
  const lead = text.length - text.trimStart().length;
  const body = text.trim();
  if (body === "") return { ref: "", name: "", nameCol: -1, cells, included };
  if (hasRef && lead <= refCol + 1) {
    const parts = body.split(/\s{2,}/);
    const ref = firstOf(parts);
    const rest = parts.slice(1).join(" ");
    const nameCol = rest === "" ? -1 : text.indexOf(rest, lead + ref.length);
    return { ref, name: rest, nameCol, cells, included };
  }
  return { ref: "", name: body, nameCol: lead, cells, included };
}

export interface Segment {
  table: number;
  /** A section heading printed above the year header ("Construction Labor"), if any. */
  heading: string | null;
  lines: string[];
}

/** The body lines of each exemption table (Tables 1 to 10 and their continuations), in order. */
export function segments(text: string): Segment[] {
  const lines = text.split("\n");
  const stop = lines.findIndex(
    (l) => /^The Nature of Tax Incidence\s*$/.test(l.trim()) && /^\S/.test(l),
  );
  const end = stop < 0 ? lines.length : stop;
  const out: Segment[] = [];
  let table = 0;
  for (let i = 0; i < end; i++) {
    const t = /^\s*Table (\d+)(?: \(continued\))?\s*$/.exec(itemAt(lines, i));
    if (t) {
      table = Number(t[1]);
      continue;
    }
    if (table === 0 || !HEADER.test(itemAt(lines, i))) continue;
    const above = (lines[i - 1] ?? "").trim();
    const heading =
      above !== "" &&
      !TAIL.test(itemAt(lines, i - 1)) &&
      !/^(Tax Code|Fiscal |Tax Year |Value of|Methods|Cost of)/.test(above)
        ? above
        : null;
    const body: string[] = [];
    let j = i + 1;
    for (; j < end; j++) {
      const l = itemAt(lines, j);
      const s = l.trim();
      if (/^Section$/.test(s)) continue;
      if (
        HEADER.test(l) ||
        /^(\* |\*\* |cbe:|Note:|“Tax Year”|\(continued\)$)/.test(s) ||
        s.startsWith("Tax Exemptions & Tax Incidence January 2025") ||
        s.endsWith("Glenn Hegar Texas Comptroller")
      )
        break;
      body.push(l);
    }
    // Trailing section headings belong to the next header ("Personal Services").
    while (body.length > 0 && lastOf(body).trim() === "") body.pop();
    if (HEADER.test(lines[j] ?? "") && body.length > 0 && !TAIL.test(lastOf(body))) body.pop();
    out.push({ table, heading, lines: body });
    i = j - 1;
  }
  return out;
}

export interface RawRow {
  ref: string | null;
  name: string;
  /** The heading it is listed under: a section of the table, or the section it is part of. */
  group: string | null;
  values: TaxBreakCell[];
}

export interface Subtotal {
  /** "Total for food and food products", "Total", "Exemptions that can be separately estimated". */
  label: string;
  values: TaxBreakCell[];
  /** The rows it adds up, by index into the table's rows. */
  of: number[];
  /** Printed figures the check adds besides rows (Table 10's "cannot be separately estimated"). */
  plus: TaxBreakCell[][];
}

export interface ReadTable {
  table: number;
  rows: RawRow[];
  subtotals: Subtotal[];
  /** Footnote marks moved from a section ("171.002(b)**") to the notes, by row index. */
  marks: { row: number; mark: string }[];
}

const OPEN_REF = /(,|-|\band|Code|subchapter)$/;
const joinText = (a: string, b: string): string =>
  a === "" ? b : b === "" ? a : /[a-z]-$/.test(a) ? `${a.slice(0, -1)}${b}` : `${a} ${b}`;

/**
 * Rebuild the rows of one table from its segments. `hasRef` is false for Tables 3 and 4, which
 * list services and discounts without Tax Code sections.
 */
export function readTable(table: number, segs: readonly Segment[], hasRef: boolean): ReadTable {
  const rows: RawRow[] = [];
  const subtotals: Subtotal[] = [];
  const marks: { row: number; mark: string }[] = [];
  let section: string | null = null;
  let sectionStart = 0;
  // The row being read, before it is complete.
  let cur: { ref: string; name: string; cells: string[] | null; included: boolean } | null = null;
  let pending = "";
  // A section with parts: its name, section and the index of its first part.
  let parent: { ref: string; name: string; first: number } | null = null;
  let sub: { name: string; col: number } | null = null;
  const where = (s: string) => `Table ${table}: ${s}`;
  const cellsOf = (c: string[] | null, included: boolean, label: string): TaxBreakCell[] => {
    if (included) return Array<TaxBreakCell>(YEARS).fill("incl");
    if (c === null) throw new Error(where(`no figures for ${label}`));
    return c.map((x) => txCell(x, where(label)));
  };
  const refOf = (r: string): string => {
    const m = /^(.*?)(\*+)$/.exec(r);
    return m ? capture(m, 1).trim() : r;
  };
  const clean = (n: string): string => n.replace(/([a-z])([1-3])$/, "$1 (note $2)");
  const flush = () => {
    if (cur === null) return;
    const ref = cur.ref;
    if (cur.cells === null && !cur.included) {
      // A section printed without figures: a parent whose parts follow, or a line the report
      // leaves blank (Table 2's 151.325, Table 7's 171.1011(k)).
      if (parent === null || parent.ref !== ref) {
        rows.push({
          ref: refOf(ref),
          name: clean(cur.name),
          group: section,
          values: Array<TaxBreakCell>(YEARS).fill("na"),
        });
      }
    } else {
      const mark = /\*+$/.exec(ref);
      rows.push({
        ref: hasRef ? refOf(ref) : null,
        name: clean(cur.name),
        group: sub?.name ?? section,
        values: cellsOf(cur.cells, cur.included, `${ref} ${cur.name}`),
      });
      if (mark) marks.push({ row: rows.length - 1, mark: mark[0] });
    }
    cur = null;
  };
  const endParent = () => {
    if (parent === null) return;
    // A section printed without figures and with no parts is a blank line, not a parent.
    if (parent.first === rows.length) {
      rows.push({
        ref: refOf(parent.ref),
        name: clean(parent.name),
        group: section,
        values: Array<TaxBreakCell>(YEARS).fill("na"),
      });
    }
    parent = null;
  };
  const total = (
    label: string,
    cells: string[] | null,
    of: number[],
    plus: TaxBreakCell[][] = [],
  ) => {
    subtotals.push({ label, values: cellsOf(cells, false, label), of, plus });
  };
  let separately: TaxBreakCell[] | null = null;

  for (const seg of segs) {
    const refCol = Math.min(
      ...seg.lines.filter((l) => l.trim() !== "").map((l) => l.length - l.trimStart().length),
    );
    if (seg.heading !== null && seg.heading !== section) {
      flush();
      endParent();
      sectionStart = rows.length;
      section = seg.heading;
    }
    for (const raw of seg.lines) {
      if (raw.trim() === "") continue;
      const l = splitLine(raw, refCol, hasRef);
      if (l.ref === "" && l.name === "" && l.cells === null) continue;
      // Totals.
      if (l.ref === "Total" || (!hasRef && /^Total\b/.test(l.name))) {
        flush();
        endParent();
        const label = l.ref === "Total" ? (l.name === "" ? "Total" : `Total: ${l.name}`) : l.name;
        const from = table === 7 ? sectionStart : 0;
        const of = rows.map((_, k) => k).filter((k) => k >= from);
        total(label, l.cells, of, separately === null ? [] : [separately]);
        continue;
      }
      if (l.ref === "" && l.name.startsWith("Total for ")) {
        flush();
        if (parent === null) throw new Error(where(`${l.name} outside a section with parts`));
        total(
          l.name,
          l.cells,
          rows.map((_, k) => k).filter((k) => k >= parent!.first),
        );
        parent = null;
        continue;
      }
      if (l.ref === "" && /^Exemptions that can(not)? be separately estimated$/.test(l.name)) {
        flush();
        endParent();
        if (l.name.includes("cannot")) {
          subtotals.push({
            label: l.name,
            values: cellsOf(l.cells, false, l.name),
            of: [],
            plus: [],
          });
          separately = cellsOf(l.cells, false, l.name);
        } else
          total(
            l.name,
            l.cells,
            rows.map((_, k) => k),
          );
        continue;
      }
      if (l.ref !== "") {
        const continues =
          cur !== null && (OPEN_REF.test(cur.ref) || /^[a-z(]/.test(l.ref)) && l.name === ""
            ? true
            : cur !== null && /^[a-z]/.test(l.ref);
        if (continues && cur !== null) {
          cur.ref = `${cur.ref} ${l.ref}`;
          if (l.name !== "") cur.name = joinText(cur.name, l.name);
          if (l.cells !== null) {
            if (cur.cells !== null) throw new Error(where(`two sets of figures for ${cur.ref}`));
            cur.cells = l.cells;
          }
          cur.included ||= l.included;
          continue;
        }
        flush();
        if (sub !== null && (l.nameCol < 0 || l.nameCol <= sub.col)) sub = null;
        endParent();
        cur = { ref: l.ref, name: joinText(pending, l.name), cells: l.cells, included: l.included };
        pending = "";
        if (cur.cells === null && !cur.included && cur.name !== "") {
          // Perhaps a section with parts; decided by the next line.
          parent = { ref: cur.ref, name: cur.name, first: rows.length };
        }
        continue;
      }
      // No section on this line.
      if (l.name !== "" && l.cells === null && !l.included) {
        if (l.name.endsWith(":")) {
          flush();
          endParent();
          sub = { name: l.name.replace(/:$/, ""), col: l.nameCol };
        } else if (/^[a-z]/.test(l.name)) {
          if (pending !== "") pending = joinText(pending, l.name);
          else if (cur !== null) cur.name = joinText(cur.name, l.name);
          else if (rows.length > 0) lastOf(rows).name = joinText(lastOf(rows).name, l.name);
          else throw new Error(where(`stray text: ${l.name}`));
          if (parent !== null && cur !== null && parent.ref === cur.ref) parent.name = cur.name;
        } else {
          flush();
          pending = joinText(pending, l.name);
        }
        continue;
      }
      if (l.name === "" && l.cells !== null) {
        if (cur === null || cur.cells !== null)
          throw new Error(where(`figures without a line: ${raw}`));
        cur.cells = l.cells;
        if (parent !== null && parent.ref === cur.ref) parent = null;
        continue;
      }
      // A name with figures and no section.
      if (cur !== null && cur.cells === null && !cur.included && cur.name === "") {
        cur.name = joinText(pending, l.name);
        pending = "";
        cur.cells = l.cells;
        cur.included = l.included;
        continue;
      }
      if (pending !== "")
        throw new Error(where(`"${pending}" before a line without a section: ${raw}`));
      if (parent !== null && cur !== null && cur.ref === parent.ref && cur.cells === null) {
        // The first part of a section with parts.
        cur = null;
      }
      if (parent !== null) {
        rows.push({
          ref: refOf(parent.ref),
          name: l.name,
          group: parent.name,
          values: cellsOf(l.cells, l.included, `${parent.ref} ${l.name}`),
        });
        continue;
      }
      if (!hasRef) {
        flush();
        rows.push({
          ref: null,
          name: l.name,
          group: section,
          values: cellsOf(l.cells, l.included, l.name),
        });
        continue;
      }
      throw new Error(where(`a line with figures that belongs to no section: ${raw}`));
    }
  }
  flush();
  endParent();
  if (pending !== "") throw new Error(where(`text left over: ${pending}`));
  return { table, rows, subtotals, marks };
}
