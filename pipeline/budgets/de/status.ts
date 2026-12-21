import { capture } from "../../../shared/must.ts";
// Readers for the Delaware General Assembly's pages: a bill's detail page (legis.delaware.gov
// BillDetail, as text) and a revenue estimate resolution (its PDF text).
//
// A bill's detail page prints its "Progress Status" ("Signed 6/30/26"; where the Governor used
// the line-item veto, the page adds it: "Signed 7/6/26 (7/6/2026 Line-Item Veto - See Governor's
// Advisory #46)"), the date it was introduced, and its chapter in the Laws of Delaware.

export interface BillStatus {
  /** "Senate Bill 335". */
  bill: string;
  /** The status as printed: "Signed 6/30/26", "Senate Finance 1/29/26". */
  status: string;
  /** "Introduced on: 6/16/26", as printed, and as YYYY-MM-DD. */
  introducedQuote: string;
  introduced: string;
  /** "Progress Status: Signed 6/30/26", as printed, when the bill was signed. */
  signedQuote: string | null;
  signed: string | null;
  /** Whether the page reports a line-item veto (or any veto). */
  veto: boolean;
  /** "85:324", when the page gives a Laws of Delaware chapter. */
  chapter: string | null;
}

/** "6/30/26" -> "2026-06-30". */
export function isoDate(us: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(us);
  if (!m) throw new Error(`not a date: ${us}`);
  const year = capture(m, 3).length === 2 ? `20${m[3]}` : capture(m, 3);
  return `${year}-${capture(m, 1).padStart(2, "0")}-${capture(m, 2).padStart(2, "0")}`;
}

export function readBillStatus(text: string): BillStatus {
  const head =
    /((?:Senate|House) (?:Joint Resolution|Bill|Substitute \d+ for (?:Senate|House) Bill) \d+) 1\d\d(?:st|nd|rd|th) General Assembly \(\d{4} - \d{4}\) Progress Status: (.+?) What typically happens next\?/.exec(
      text,
    );
  if (!head) throw new Error("bill detail: no Progress Status");
  const status = capture(head, 2).trim();
  const intro = /Introduced on: (\d{1,2}\/\d{1,2}\/\d{2})/.exec(text);
  if (!intro) throw new Error("bill detail: no introduction date");
  const signed = /^Signed (\d{1,2}\/\d{1,2}\/\d{2})\b/.exec(status);
  const chapter = /Volume:Chapter: Laws of Delaware \."> (\d+:\d+)/.exec(text);
  return {
    bill: capture(head, 1),
    status,
    introducedQuote: intro[0],
    introduced: isoDate(capture(intro, 1)),
    signedQuote: signed ? `Progress Status: ${signed[0]}` : null,
    signed: signed ? isoDate(capture(signed, 1)) : null,
    veto: /veto/i.test(status),
    chapter: chapter ? capture(chapter, 1) : null,
  };
}

export interface RevenueResolution {
  /** "SENATE JOINT RESOLUTION NO. 22" as printed. */
  heading: string;
  fy: number;
  /** $ millions as printed, and the clause each is read from. */
  gross: { printed: string; value: number; quote: string };
  refunds: { printed: string; value: number; quote: string };
  net: { printed: string; value: number; quote: string };
}

const millions = (s: string) => Number(s.replace(/,/g, ""));

/**
 * The resolving clause of a revenue estimate resolution: "the estimated gross general fund
 * revenue for Fiscal Year 2027 is $7,841.3 million, estimated revenue refunds are $563.8 million,
 * estimated net State general fund revenue is $7,277.5 million ...". The net must be gross less
 * refunds.
 */
export function readRevenueResolution(text: string, fy: number): RevenueResolution {
  const flat = text.replace(/^\s*\d+\s{2,}/gm, " ").replace(/\s+/g, " ");
  const heading = /(SENATE|HOUSE) JOINT RESOLUTION NO\. \d+/.exec(flat);
  if (!heading) throw new Error("revenue resolution: no heading");
  if (!flat.includes(`THE OFFICIAL GENERAL FUND REVENUE ESTIMATE FOR FISCAL YEAR ${fy}.`))
    throw new Error(`revenue resolution: not the Fiscal Year ${fy} estimate`);
  const g = new RegExp(
    `estimated gross general fund revenue for Fiscal Year ${fy} is \\$([\\d,]+\\.\\d) million`,
  ).exec(flat);
  const r = /estimated revenue refunds are \$([\d,]+\.\d) million/.exec(flat);
  const n = /estimated net State general fund revenue is \$([\d,]+\.\d) million/.exec(flat);
  if (!g || !r || !n)
    throw new Error("revenue resolution: the resolving clause is not as expected");
  const fig = (m: RegExpExecArray) => ({
    printed: capture(m, 1),
    value: millions(capture(m, 1)),
    quote: m[0],
  });
  const out = { heading: heading[0], fy, gross: fig(g), refunds: fig(r), net: fig(n) };
  if (
    Math.round(out.gross.value * 10) - Math.round(out.refunds.value * 10) !==
    Math.round(out.net.value * 10)
  )
    throw new Error("revenue resolution: gross less refunds is not the net revenue");
  return out;
}
