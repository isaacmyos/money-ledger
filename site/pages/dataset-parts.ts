// What the pages of a place's published datasets (capital budgets, contracts) say the same way.
import { note } from "../ui/components/kit.ts";
import { escText } from "../ui/html.ts";
import type { Context } from "./place.ts";

/** Whose data the page shows: "Austin's city government", "Texas's state government". */
export const govWords = (c: Context): string =>
  c.file.place.kind === "city" ? `${c.name}'s ${c.govNoun}` : `${c.name}'s state government`;

/** The dataset's notes as a list, or nothing when it has none. */
export const datasetNotes = (notes: readonly string[]): string =>
  notes.length === 0
    ? ""
    : note(
        `<ul>${notes.map((n) => `<li>${escText(n)}</li>`).join("")}</ul>`,
        "Notes on this dataset",
      );
