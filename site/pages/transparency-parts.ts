// Small pieces the transparency pages share: the category mini-bar, the corrections invitation and
// lookups from a FIPS code to its place file. Styles live in transparency.css.
import { readFileSync } from "node:fs";
import type { PlaceFile } from "../../schema/types.ts";
import { esc, num } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { states, type SiteData } from "./data.ts";
import { CORRECTIONS_URL } from "./transparency-words.ts";

export const TRANSPARENCY_CSS_PATH = "/transparency.css";

/** The pages' own rules, appended to the design system's stylesheet by the build. */
export const transparencyStyles = (): string =>
  readFileSync(new URL("./transparency.css", import.meta.url), "utf8");

const MINI_W = 56;
const MINI_H = 6;

/**
 * A category's share of points as a short bar with its number beside it, so the value never
 * depends on the bar alone. Null (nothing checked in the category) reads as a dash.
 */
export function miniBar(score: number | null, label: string): string {
  if (score === null)
    return `<span class="tr-mini tr-mini--none"><span aria-hidden="true">–</span><span class="sr">${esc(label)}: not checked</span></span>`;
  const fill =
    score <= 0
      ? ""
      : `<rect class="tr-mini-fill" width="${num((MINI_W * score) / 100)}" height="${MINI_H}" rx="3"/>`;
  return `<span class="tr-mini"><svg class="tr-mini-svg" width="${MINI_W}" height="${MINI_H}" aria-hidden="true" focusable="false"><rect class="tr-mini-track" width="${MINI_W}" height="${MINI_H}" rx="3"/>${fill}</svg><span class="tr-mini-num"><span class="sr">${esc(label)}: </span>${Math.round(score)}</span></span>`;
}

/** The invitation to send corrections; there is no email address, only the public issue list. */
export function correctionsNote(): string {
  return `<div class="notice notice--empty tr-corrections">${icon("info", "icon notice-icon")}<div class="notice-text"><h2 class="notice-title">Corrections are welcome</h2><p class="notice-body">If you work for a government we checked, or anyone else, and a value here is wrong or out of date, please tell us with a link to the official page that shows it. We re-check and change the value, and the date checked, in public.</p><p class="notice-links"><a href="${esc(CORRECTIONS_URL)}">Open an issue on GitHub</a></p></div></div>`;
}

/** State and DC place files by FIPS code. */
export function statesByFips(data: SiteData): Map<string, PlaceFile> {
  return new Map(states(data).map((s) => [s.place.id, s]));
}

export const statePath = (file: PlaceFile): string => `transparency/${file.place.slug}`;
