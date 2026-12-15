// Small pieces the transparency pages share: the category mini-bar, the evidence-first notice, the
// corrections invitation and lookups from a FIPS code to its place file. Styles live in
// transparency.css.
import { readFileSync } from "node:fs";
import type { PlaceFile } from "../../schema/types.ts";
import { REPORT_URL } from "../repo.ts";
import { esc, num } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { states, type SiteData } from "./data.ts";
import { EVIDENCE_FIRST, ofWords } from "./transparency-words.ts";
import { explorerCss } from "./transparency-explorer.ts";

export const TRANSPARENCY_CSS_PATH = "/transparency.css";

/** The pages' own rules, appended to the design system's stylesheet by the build. */
export const transparencyStyles = (): string =>
  `${readFileSync(new URL("./transparency.css", import.meta.url), "utf8")}\n${explorerCss()}`;

const MINI_W = 56;
const MINI_H = 6;

/**
 * A category's share of points as a short bar with its number beside it, so the value never
 * depends on the bar alone. With fewer than half of the group's criteria checked, no share is
 * shown, only how many were checked: "0" from 1 of 3 would read as a total failure (review I3).
 * A partly checked group says how much: "2 of 3".
 */
export function miniBar(
  score: number | null,
  label: string,
  coverage?: { known: number; total: number },
): string {
  const few = coverage !== undefined && coverage.known * 2 < coverage.total;
  const partial =
    coverage !== undefined && coverage.known < coverage.total
      ? `<span class="tr-mini-known">${ofWords(coverage.known, coverage.total)}${few ? "" : `<span class="sr"> checked</span>`}</span>`
      : "";
  if (score === null || few) {
    const why =
      coverage === undefined || coverage.known === 0
        ? "not checked"
        : `${ofWords(coverage.known, coverage.total)} checked, too few to show a share`;
    return `<span class="tr-mini tr-mini--none"><span aria-hidden="true">–</span><span class="sr">${esc(label)}: ${esc(why)}</span>${coverage !== undefined && coverage.known > 0 ? `<span class="tr-mini-known" aria-hidden="true">${ofWords(coverage.known, coverage.total)}</span>` : ""}</span>`;
  }
  const fill =
    score <= 0
      ? ""
      : `<rect class="tr-mini-fill" width="${num((MINI_W * score) / 100)}" height="${MINI_H}" rx="3"/>`;
  return `<span class="tr-mini"><svg class="tr-mini-svg" width="${MINI_W}" height="${MINI_H}" aria-hidden="true" focusable="false"><rect class="tr-mini-track" width="${MINI_W}" height="${MINI_H}" rx="3"/>${fill}</svg><span class="tr-mini-num"><span class="sr">${esc(label)}: </span>${Math.round(score)}</span>${partial}</span>`;
}

/** The notice every transparency page and card shows while scores aren't published. */
export function evidenceFirst(): string {
  return `<p class="tr-draft">${icon("info", "icon")}<span>${esc(EVIDENCE_FIRST)} The 16 criteria are a draft under review.</span></p>`;
}

/** The invitation to send corrections; there is no email address, only the public issue list. */
export function correctionsNote(): string {
  return `<div class="notice notice--empty tr-corrections">${icon("info", "icon notice-icon")}<div class="notice-text"><h2 class="notice-title">Corrections are welcome</h2><p class="notice-body">If a value here is wrong or out of date, whether you work for the government we checked or not, please tell us with a link to the official page that shows it. We re-check and change the value, and the date checked, in public.</p><p class="notice-links"><a href="${esc(REPORT_URL)}">Open an issue on GitHub</a></p></div></div>`;
}

/** State and DC place files by FIPS code. */
export function statesByFips(data: SiteData): Map<string, PlaceFile> {
  return new Map(states(data).map((s) => [s.place.id, s]));
}

/**
 * A state's evidence page: its Transparency tab (redesign D4). The old /transparency/<st>/
 * address redirects here (vercel.json).
 */
export const statePath = (file: PlaceFile): string => `${file.place.slug}/transparency`;
