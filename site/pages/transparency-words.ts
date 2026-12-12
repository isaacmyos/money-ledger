// Plain words for transparency values, points, scores and ranks. Shared by the transparency pages
// and the cards on state and city pages, so every place says the same thing the same way.
import type { FacEntry } from "../../pipeline/transparency/audits.ts";
import { criterion, isVolcker, type Evidence } from "../../pipeline/transparency/evidence.ts";
import {
  notRankedLabel,
  SCORE_BANDS,
  type PlaceScore,
} from "../../pipeline/transparency/scores-schema.ts";

export const NOT_CHECKED = "Couldn't confirm";

/** 1st, 2nd, 3rd, 11th, 22nd. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** "5th", or "tied for 5th" when another place has the same rank (the table shows "=5"). */
export function rankWords(rank: number, all: readonly { rank: number | null }[]): string {
  const shared = all.filter((p) => p.rank === rank).length > 1;
  return `${shared ? "tied for " : ""}${ordinal(rank)}`;
}

/** "93.3" or "75" (no trailing ".0"). */
export const scoreText = (score: number): string =>
  Number.isInteger(score) ? String(score) : score.toFixed(1);

/** "Very high" for a ranked state, or "Not ranked yet: we checked 13 of 16". */
export const bandLabel = (p: PlaceScore): string => {
  const band = p.band === null ? undefined : SCORE_BANDS[p.band];
  return band === undefined ? notRankedLabel(p.known) : band.label;
};

/** What every page says while scores aren't published (PUBLISH_TRANSPARENCY_SCORES). */
export const EVIDENCE_FIRST =
  "We're publishing the evidence first. Scores will follow once the criteria are final.";

/** "16 of 16", "1 of 3". */
export const ofWords = (known: number, total: number): string => `${known} of ${total}`;

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The recorded value in words: "Yes", "Partly", "42 days behind", "11 years". */
export function valueWords(e: Evidence, audit?: FacEntry): string {
  const v = e.value;
  if (v === "unknown") return NOT_CHECKED;
  const kind = criterion(e.criterion).kind;
  if (typeof v === "number") {
    if (kind === "years") return plural(v, "year", "years");
    if (e.criterion === 3)
      return v === 0 ? "Current to the day" : `${plural(v, "day", "days")} behind`;
    return `${plural(v, "day", "days")} after year end`;
  }
  if (e.criterion === 11 && audit !== undefined) {
    if (v === "yes") return `Yes, ${plural(audit.days, "day", "days")} after year end`;
    return audit.nextAuditOverdueNotFiled
      ? `No, fiscal ${audit.auditYear + 1} audit overdue`
      : `No, ${plural(audit.days, "day", "days")} after year end`;
  }
  return v === "yes" ? "Yes" : v === "partial" ? "Partly" : "No";
}

/** "1 point", "½ point", "0 points", "Not counted". */
export function pointsWords(points: number | null): string {
  if (points === null) return "Not counted";
  if (points === 1) return "1 point";
  if (points === 0.5) return "½ point";
  return "0 points";
}

/** Where the evidence came from, for the receipt link. */
export function receiptWords(e: Evidence): string {
  if (isVolcker(e)) return "Volcker Alliance data";
  if (e.url.startsWith("https://app.fac.gov/")) return "Federal Audit Clearinghouse record";
  return "Official page";
}

/** "Washington", but "the District" in running text. */
export const subject = (name: string): string => (/^District\b/.test(name) ? "the District" : name);

/**
 * How much we could answer, in words that never count a "No" as a gap or as a "Yes": "We could
 * answer 15 of the 16 criteria; 2 of the answers are no." (reviews states-b P2, states-c 3).
 */
export function answeredWords(evidence: readonly Evidence[]): string {
  const answered = evidence.filter((e) => e.value !== "unknown").length;
  const no = evidence.filter((e) => e.value === "no").length;
  const of =
    answered === evidence.length
      ? `all ${evidence.length}`
      : `${answered} of the ${evidence.length}`;
  const noWords =
    no === 0
      ? "none of the answers is no"
      : no === 1
        ? "1 of the answers is no"
        : `${no} of the answers are no`;
  return `We could answer ${of} criteria; ${noWords}.`;
}
