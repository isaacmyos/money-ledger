// Reader for the District of Columbia's Local Budget Act as the D.C. Law Library prints it
// (code.dccouncil.gov/us/dc/council/laws/<law>). Section 2 opens with the operating total ("shall
// not exceed ... or $21,876,166,228 (of which $12,242,076,569 shall be from local funds, ...)"),
// then appropriates by title: an <h1> per appropriation title ("Governmental Direction and
// Support"), a paragraph with the title's amount and its funds, and one numbered paragraph per
// agency ("(1) Board of Elections: $15,678,839 from local funds;" or "... $4,092,650 (including
// $3,934,552 from local funds and $158,098 from other funds); provided, ..."). The titles end at
// "Reserve Accounts" (then capital outlay and contingent appropriations, which are not operating
// appropriations).
//
// The act prints every figure in whole dollars, each rounded on its own, so an agency's funds may
// add to a dollar or two more or less than its amount; the checks allow the printed rounding.
import { htmlToText } from "../lib/html.ts";
import { capture } from "../../../shared/must.ts";

export interface ActAgency {
  /** The paragraph number within its title. */
  n: number;
  /** The agency's name as printed. */
  name: string;
  amount: number;
  /** The amount exactly as printed ("$100,000,00" where the act drops a digit). */
  printed: string;
  /** Whether the printed amount is a well-formed figure (digits in groups of three). */
  wellFormed: boolean;
  /** The amounts of the funds the paragraph lists ("including $A from ..., $B from ..."), if any. */
  parts: number[];
  /** The part from local funds (0 when the paragraph names none). */
  local: number;
  title: string;
}

export interface ActTitle {
  name: string;
  amount: number;
  local: number;
  agencies: ActAgency[];
}

export interface ActFund {
  /** The fund as printed, without the citation of the Federal Portion Budget Request Act's passage. */
  name: string;
  amount: number;
}

export interface LocalBudgetAct {
  /** The operating total: "shall not exceed ... or $<total>". */
  total: number;
  /** The operating total by fund, as the same clause lists it. */
  funds: ActFund[];
  titles: ActTitle[];
  /** The capital outlay appropriation's net increase, when printed. */
  capital: number | null;
}

const money = (s: string) => Number(s.replace(/[$,]/g, ""));

/** Each <h1> and <p> of the page, in order, as visible text. */
function blocks(html: string): { tag: string; attrs: string; text: string }[] {
  const out: { tag: string; attrs: string; text: string }[] = [];
  for (const m of html.matchAll(/<(h1|p)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const block = { tag: capture(m, 1), attrs: capture(m, 2), text: htmlToText(capture(m, 3)) };
    // A paragraph with no class continues the one before it: the Law Library sometimes splits an
    // agency's paragraph in two ("... $90,588,515 (including" / "$47,842,780 from local funds ...").
    const last = out.at(-1);
    if (block.tag === "p" && !block.attrs.includes("class=") && last && last.tag === "p")
      last.text = `${last.text} ${block.text}`;
    else out.push(block);
  }
  return out;
}

/** "$X (including $A from local funds, $B from other funds)" or "$X from local funds": the local part. */
export function localPart(amount: number, rest: string): number {
  // The list closes with ")"; one FY 2023 paragraph forgets it and ends with ";".
  const including = /^\s*\((?:including|of which)\b([^);]*)/.exec(rest);
  if (including) {
    const m = /\$([\d,]+) (?:from|in) local funds/.exec(capture(including, 1));
    return m ? money(capture(m, 1)) : 0;
  }
  return /^\s*(?:from|in) local funds\b/.test(rest) ? amount : 0;
}

/** The amounts listed in "(including $A from ..., $B from ...)" after an amount. */
export function partsOf(rest: string): number[] {
  const including = /^\s*\((?:including|of which)\b([^);]*)/.exec(rest);
  if (!including) return [];
  return [...capture(including, 1).matchAll(/\$([\d,]+) (?:from|in) /g)].map((m) =>
    money(capture(m, 1)),
  );
}

/** The operating total and its funds, from the clause "shall not exceed ... or $T (of which ...);". */
export function readTotalClause(text: string): { total: number; funds: ActFund[] } {
  const m = /shall not exceed [^$]*?\$([\d,]+) \(of which ([\s\S]*?)\)\s*;/.exec(text);
  if (!m) throw new Error("the operating total clause is not printed as expected");
  const inner = capture(m, 2);
  const funds: ActFund[] = [];
  const re =
    /\$([\d,]+) shall be from ([\s\S]*?)(?=(?:,|;)?\s*(?:and )?\$[\d,]+ shall be from |$)/g;
  for (const f of inner.matchAll(re)) {
    const name = capture(f, 2)
      // The federal payments cite the Federal Portion Budget Request Act's passage and enrolled bill.
      .replace(/, (?:passed|enacted) on [^(]*\([^)]*\)\s*(?:\((?:[^()]|\([^)]*\))*\))?/, "")
      .replace(/^\s*|[\s,;]*$/g, "");
    funds.push({ name, amount: money(capture(f, 1)) });
  }
  if (funds.length === 0) throw new Error("the operating total clause lists no funds");
  return { total: money(capture(m, 1)), funds };
}

export function readLocalBudgetAct(html: string): LocalBudgetAct {
  const all = blocks(html);
  const start = all.findIndex(
    (b) => b.tag === "h1" && b.text.startsWith("DISTRICT OF COLUMBIA BUDGET FOR THE FISCAL YEAR"),
  );
  if (start < 0) throw new Error("no budget heading");
  const clause = all.slice(start).find((b) => b.text.includes("shall not exceed"));
  if (!clause) throw new Error("no operating total clause");
  const { total, funds } = readTotalClause(clause.text);

  const end = all.findIndex(
    (b, i) => i > start && b.tag === "h1" && /^Reserve Accounts$/.test(b.text),
  );
  if (end < 0) throw new Error("no Reserve Accounts heading after the titles");
  const titles: ActTitle[] = [];
  let current: ActTitle | null = null;
  for (const b of all.slice(start + 1, end)) {
    if (b.tag === "h1") {
      current = { name: b.text, amount: 0, local: 0, agencies: [] };
      titles.push(current);
      continue;
    }
    if (!current) continue;
    // The title's own paragraph: the first after its heading (FY 2020 and 2021 print it unclassed).
    if (!b.attrs.includes("text-indent-2") && current.amount === 0) {
      const m = /\$([\d,]+)/.exec(b.text);
      if (!m) throw new Error(`${current.name}: no amount in the title's paragraph`);
      current.amount = money(capture(m, 1));
      current.local = localPart(current.amount, b.text.slice(m.index + m[0].length));
      continue;
    }
    if (b.attrs.includes("text-indent-2")) {
      const m = /^\((\d+)\)\s*(.+?)\s*(?::|\.?\s*[-–—\u00ad]+|\.)\s*\$+([\d,]+)/.exec(b.text);
      if (!m) {
        // FY 2021's Workforce Investments Account appropriates no amount ("- to be increased as
        // authorized under the Revised Revenue Estimate heading"): it holds the place with 0.
        const none = /^\((\d+)\)\s*(.+?)\.?\s*[-–—:]\s*to be increased as authorized\b/.exec(
          b.text,
        );
        if (none) {
          current.agencies.push({
            n: Number(none[1]),
            name: capture(none, 2).trim(),
            amount: 0,
            printed: "",
            wellFormed: true,
            parts: [],
            local: 0,
            title: current.name,
          });
          continue;
        }
        if (/^\(\d+\)/.test(b.text))
          throw new Error(`${current.name}: paragraph not read: ${b.text.slice(0, 80)}`);
        continue;
      }
      const amount = money(capture(m, 3));
      const rest = b.text.slice(m[0].length);
      current.agencies.push({
        n: Number(m[1]),
        name: capture(m, 2).trim(),
        amount,
        printed: `$${capture(m, 3)}`,
        wellFormed: /^\d{1,3}(,\d{3})*$/.test(capture(m, 3)),
        parts: partsOf(rest),
        local: localPart(amount, rest),
        title: current.name,
      });
    }
  }
  const capitalAt = all.findIndex(
    (b, i) => i > end && b.tag === "h1" && /^Capital Outlay$/.test(b.text),
  );
  const capitalText = capitalAt < 0 ? undefined : all[capitalAt + 1]?.text;
  const cap = capitalText ? /net increase of \$([\d,]+)/.exec(capitalText) : null;
  const capital = cap ? money(capture(cap, 1)) : null;
  for (const t of titles) {
    if (t.amount === 0) throw new Error(`${t.name}: no title amount`);
    if (t.agencies.length === 0) throw new Error(`${t.name}: no agencies read`);
    t.agencies.forEach((a, i) => {
      if (a.n !== i + 1) throw new Error(`${t.name}: paragraph ${i + 1} is numbered ${a.n}`);
    });
  }
  return { total, funds, titles, capital };
}
