// The quiet notes under a category list or "$100" bar naming what isn't in it, and why.
// Not reported and not counted are different facts, so they get different sentences.
import type { Split } from "../categories.ts";
import { esc } from "../html.ts";
import { icon } from "../icons.ts";

export function splitNotes(split: Split): string {
  const notes: string[] = [];
  if (split.notReported.length > 0) {
    notes.push(
      `<p class="block-note">${icon("gap", "icon")}<span>Not reported, so not included: ${esc(split.notReported.join(", "))}.</span></p>`,
    );
  }
  if (split.outsideBasis.length > 0) {
    notes.push(
      `<p class="block-note">${icon("outside", "icon")}<span>Not counted in this measure: ${esc(split.outsideBasis.join(", "))}.</span></p>`,
    );
  }
  return notes.join("\n");
}
