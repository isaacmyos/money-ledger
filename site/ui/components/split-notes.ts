// The quiet notes under a category list or "$100" bar naming what isn't in it, and why.
// Not reported and not counted are different facts, so they get different sentences.
import type { Split } from "../categories.ts";
import { esc } from "../html.ts";
import { NOT_COUNTED } from "../format.ts";
import { icon } from "../icons.ts";

export function splitNotes(
  split: Split,
  options: { zeros?: boolean; period?: string | undefined } = {},
): string {
  const notes: string[] = [];
  if (split.notReported.length > 0) {
    notes.push(
      `<p class="block-note">${icon("gap", "icon")}<span>Not reported, so not included: ${esc(split.notReported.join(", "))}.</span></p>`,
    );
  }
  if (split.outsideBasis.length > 0) {
    notes.push(
      `<p class="block-note">${icon("outside", "icon")}<span>${NOT_COUNTED}: ${esc(split.outsideBasis.join(", "))}.</span></p>`,
    );
  }
  // A real zero is a fact worth a line in a full list, but not under the first-screen bar.
  if (options.zeros === true && split.none.length > 0) {
    notes.push(
      `<p class="block-note">${icon("info", "icon")}<span>None recorded${options.period === undefined ? "" : ` in ${esc(options.period)}`}: ${esc(split.none.join(", "))}.</span></p>`,
    );
  }
  return notes.join("\n");
}
