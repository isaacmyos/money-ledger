import { capture, oneOf } from "../../../shared/must.ts";
// Reader for Part II (section 3, "Program Appropriations") of Hawaii's General Appropriations Act
// as printed in the Session Laws of Hawaii (data.capitol.hawaii.gov/slh/). Section 3 lists every
// program of the executive branch as an item ("19. AGR141 - AGRICULTURAL RESOURCE MANAGEMENT"),
// then one line per means of financing (MOF): the expending agency, the amount for the first fiscal
// year and its MOF letter, and the amount for the second year and its letter. Position ceilings
// (permanent "*", temporary "#") are printed on the lines just above the amount they belong to.
// The act prints no totals.
//
// Line-item vetoes: the Session Laws print the act as it became law. Where the Governor reduced an
// item, the item keeps the passed amount (struck through) and the reduced amount is printed with
// the note mark "1" ("Item vetoed, replaced, and initialed"). Two layouts occur:
//   - "replacement-line" (2023, 2025): the reduced amount sits on its own line under the struck
//     one, in the same column: "289,634,091 A1" (or "A 1").
//   - "same-line" (2021): the reduced amount follows the struck one on the same line, the note mark
//     run into its last digit: "345,000 V 01" is 345,000 struck and replaced by 0.
// Either way the amount that became law is the replacement; the reader returns it, with the struck
// amount kept for the snapshot's notes. Nothing is subtracted.
//
// Every line of section 3 must be one the reader knows (item, name continuation, positions, amounts,
// a replacement, page furniture); any other line stops the place.

const ACT_KINDS = ["OPERATING", "INVESTMENT CAPITAL"] as const;
export type ActKind = (typeof ACT_KINDS)[number];
export type VetoLayout = "replacement-line" | "same-line" | "none";

export interface ActVeto {
  /** 0 for the first fiscal year's column, 1 for the second. */
  year: 0 | 1;
  /** The amount the Legislature passed, printed struck through. */
  passed: number;
  /** The amount that became law, printed with the veto note. */
  enacted: number;
}

export interface ActAmount {
  kind: ActKind;
  agency: string;
  /** The MOF letter of each year's column. */
  mof: [string, string];
  /** Each year's amount as enacted; null where the column prints only the MOF letter. */
  amount: [number | null, number | null];
  vetoes: ActVeto[];
  page: number;
}

/**
 * One line of position ceilings: permanent ("*") or temporary ("#") FTE for each year. They are
 * printed above the amount of the fund that pays for them, and once in a while after an item's
 * last amount, so they are kept with the item, not with a fund.
 */
export interface ActPositions {
  mark: "*" | "#";
  value: [number | null, number | null];
  page: number;
}

export interface ActItem {
  no: string;
  program: string;
  /** "BED100 - STRATEGIC MARKETING AND SUPPORT", wrapped lines joined. */
  label: string;
  page: number;
  amounts: ActAmount[];
  positions: ActPositions[];
}

export interface ActPage {
  page: number;
  text: string;
}

const ITEM = /^(\d+(?:\.\d+)?)\.\s+([A-Z]{3}\d{3}[A-Z]?)\s+[-–]\s+(\S.*)$/;
// "OPERATING   AGR   4,221,136 A  1,798,532 A", "AGR   1,000 N   N", "AGR   P   164,450 P"
const AMOUNT =
  /^(?:(OPERATING|INVESTMENT CAPITAL)\s+)?([A-Z]{3})\s+(?:(\d[\d,]*)\s*)?([A-Z])()\s+(?:(\d[\d,]*)\s*)?([A-Z])()$/;
// The same, with the 2021 layout's replacement after either year's letter: "HMS 134,000 V 01 ...".
// Tried only when AMOUNT does not match, so "A 5,001 A" is never read as a veto.
const AMOUNT_VETOED =
  /^(?:(OPERATING|INVESTMENT CAPITAL)\s+)?([A-Z]{3})\s+(?:(\d[\d,]*)\s*)?([A-Z])(?:\s+(\d[\d,]*1))?\s+(?:(\d[\d,]*)\s*)?([A-Z])(?:\s+(\d[\d,]*1))?$/;
const KIND_ALONE = /^(OPERATING|INVESTMENT CAPITAL)$/;
const POSITIONS = /^(?:(\d[\d,]*\.\d\d)\s*)?([*#])(?:\s+(?:(\d[\d,]*\.\d\d)\s*)?([*#]))?$/;
const REPLACEMENT = /^(\d[\d,]*)\s+([A-Z])\s?1(?:\s+(\d[\d,]*)\s+([A-Z])\s?1)?$/;
const FURNITURE = [
  /^ACT\s*\d+$/,
  /^P\s?RO\s?G\s?R\s?A\s?M\s+A\s?P\s?P\s?RO\s?P\s?R\s?I\s?AT\s?I\s?O\s?N\s?S$/,
  /^APPROPRIATIONS$/,
  /^FISCAL\s+M\s+FISCAL\s+M$/,
  /^ITEM\s+PROG\./,
  /^NO\.\s+ID\s+PROGRAM/,
  /^\d{1,4}$/, // folio
  /\.indd\s+\d+\s+FINAL\s/, // the typesetter's slug line
  /^[A-K]\.\s+[A-Z][A-Z ,&-]+$/, // program area heading: "A. ECONOMIC DEVELOPMENT"
];

const figure = (s: string): number => {
  if (!/^\d{1,3}(,\d{3})*(\.\d+)?$/.test(s)) throw new Error(`not a figure: ${s}`);
  return Number(s.replace(/,/g, ""));
};

/** "345,0001" (the note mark run into the figure) -> 345,000; "01" -> 0. */
export function withoutNoteMark(s: string): number {
  const bare = s.slice(0, -1);
  if (!s.endsWith("1") || !/^\d{1,3}(,\d{3})*$/.test(bare))
    throw new Error(`"${s}" is not a figure followed by the veto note mark 1`);
  return figure(bare);
}

/** The printed page number (folio) of a Session Laws page, from its own text. */
export function actFolio(text: string): string | null {
  const lines = text.split("\n").map((l) => l.trim());
  const folios = lines.filter((l) => /^\d{1,4}$/.test(l));
  return folios.at(-1) ?? null;
}

/**
 * Section 3's items, from the pages that hold it (the first holds "SECTION 3. APPROPRIATIONS", the
 * last "PART III."). Throws on any line it does not recognise.
 */
export function readActSection3(pages: ActPage[], vetoLayout: VetoLayout): ActItem[] {
  const items: ActItem[] = [];
  let started = false;
  let done = false;
  let item: ActItem | null = null;
  let kind: ActKind | null = null;
  let naming = false;
  let last: ActAmount | null = null;
  // Where each amount line prints its two MOF letters, to place a replacement under its column.
  const letterAt = new Map<ActAmount, [number, number]>();
  for (const { page, text } of pages) {
    for (const raw of text.split("\n")) {
      if (done) break;
      const lineText = raw.replace(/\t/g, " ");
      const line = lineText.trim();
      if (!started) {
        if (/^SECTION 3\.\s+APPROPRIATIONS\./.test(line)) started = true;
        continue;
      }
      if (/^(PART III\.|SECTION 4\.)/.test(line)) {
        done = true;
        break;
      }
      if (line === "" || FURNITURE.some((re) => re.test(line))) continue;
      const head = ITEM.exec(line);
      if (head) {
        item = {
          no: head[1] ?? "",
          program: head[2] ?? "",
          label: "",
          page,
          amounts: [],
          positions: [],
        };
        item.label = `${item.program} - ${(head[3] ?? "").trim()}`;
        items.push(item);
        kind = null;
        last = null;
        naming = true;
        continue;
      }
      if (!item) {
        // Section 3's opening paragraph, before the first item.
        if (items.length === 0) continue;
        throw new Error(`p${page}: line outside an item: "${line}"`);
      }
      const alone = KIND_ALONE.exec(line);
      if (alone) {
        kind = oneOf(capture(alone, 1), ACT_KINDS, "an appropriation kind");
        naming = false;
        continue;
      }
      const pos = POSITIONS.exec(line);
      if (pos) {
        naming = false;
        // The act prints a mark in both years' columns ("* 7.50 *" when the first is blank); a
        // lone mark would leave the year unknown.
        if (pos[4] === undefined)
          throw new Error(`p${page}: position line with one column: "${line}"`);
        if (pos[2] !== pos[4]) throw new Error(`p${page}: mixed position marks: "${line}"`);
        item.positions.push({
          mark: pos[2] as "*" | "#",
          value: [pos[1] ? figure(pos[1]) : null, pos[3] ? figure(pos[3]) : null],
          page,
        });
        continue;
      }
      const amt =
        AMOUNT.exec(line) ?? (vetoLayout === "same-line" ? AMOUNT_VETOED.exec(line) : null);
      if (amt) {
        naming = false;
        if (amt[1]) kind = oneOf(amt[1], ACT_KINDS, "an appropriation kind");
        if (!kind)
          throw new Error(`p${page}: amount before OPERATING or INVESTMENT CAPITAL: "${line}"`);
        const vetoes: ActVeto[] = [];
        const amount: [number | null, number | null] = [
          amt[3] ? figure(amt[3]) : null,
          amt[6] ? figure(amt[6]) : null,
        ];
        for (const [y, rep] of [
          [0, amt[5]],
          [1, amt[8]],
        ] as const) {
          if (!rep) continue;
          if (vetoLayout !== "same-line")
            throw new Error(
              `p${page}: a same-line veto in an act read as ${vetoLayout}: "${line}"`,
            );
          const passed = amount[y];
          if (passed === null) throw new Error(`p${page}: veto of a blank column: "${line}"`);
          const enacted = withoutNoteMark(rep);
          vetoes.push({ year: y, passed, enacted });
          amount[y] = enacted;
        }
        const letters = [...lineText.matchAll(/(?<=[\d\s])([A-Z])(?=\s|\d|$)/g)].map(
          (m) => m.index,
        );
        last = {
          kind,
          agency: amt[2] ?? "",
          mof: [amt[4] ?? "", amt[7] ?? ""],
          amount,
          vetoes,
          page,
        };
        letterAt.set(last, [letters.at(-2) ?? -1, letters.at(-1) ?? -1]);
        item.amounts.push(last);
        continue;
      }
      const rep = REPLACEMENT.exec(line);
      if (rep) {
        if (vetoLayout !== "replacement-line")
          throw new Error(
            `p${page}: a replacement line in an act read as ${vetoLayout}: "${line}"`,
          );
        if (!last) throw new Error(`p${page}: replacement with no amount above it: "${line}"`);
        const found = [...lineText.matchAll(/(\d[\d,]*)\s+([A-Z])\s?1(?=\s|$)/g)];
        for (const m of found) {
          const at = m.index + m[0].indexOf(m[2] ?? "", (m[1] ?? "").length);
          const dist: number[] = (letterAt.get(last) ?? [-1, -1]).map((c) => Math.abs(c - at));
          const y: 0 | 1 = (dist[0] ?? Infinity) <= (dist[1] ?? Infinity) ? 0 : 1;
          if (Math.min(...dist) > 6)
            throw new Error(`p${page}: replacement not under either column: "${line}"`);
          const passed = last.amount[y];
          if (passed === null || last.mof[y] !== m[2])
            throw new Error(`p${page}: replacement does not match the amount above it: "${line}"`);
          const enacted = figure(m[1] ?? "");
          last.vetoes.push({ year: y, passed, enacted });
          last.amount[y] = enacted;
        }
        continue;
      }
      if (naming && /^[A-Z0-9][A-Z0-9 ,.'’&()/–-]*$/.test(line)) {
        // The item's name wrapped onto this line; a hyphen at the end of a word joins the halves.
        item.label = /[A-Z]-$/.test(item.label)
          ? `${item.label.slice(0, -1)}${line}`
          : `${item.label} ${line}`;
        continue;
      }
      throw new Error(`p${page}: unrecognised line in section 3: "${line}"`);
    }
  }
  if (!started) throw new Error("SECTION 3. APPROPRIATIONS not found");
  if (!done) throw new Error("PART III. not found after section 3");
  return items;
}

/** Every veto the reader applied, for the snapshot notes and the count check. */
export function vetoesOf(items: ActItem[]): { item: ActItem; amount: ActAmount; veto: ActVeto }[] {
  return items.flatMap((item) =>
    item.amounts.flatMap((amount) => amount.vetoes.map((veto) => ({ item, amount, veto }))),
  );
}
