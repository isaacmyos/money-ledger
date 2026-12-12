// A term readers may not know, defined in place. Tap opens a short definition; the full entry
// lives in the glossary. Valid inside a paragraph.
import { esc, stableId } from "../html.ts";
import { popover } from "../popover.ts";

export interface GlossaryTermProps {
  /** The words as they appear in the sentence. */
  term: string;
  /** One or two plain sentences. */
  definition: string;
  href?: string | undefined;
  id?: string | undefined;
}

export function glossaryTerm({ term, definition, href, id }: GlossaryTermProps): string {
  const popId = id ?? stableId("term", term, definition);
  const more =
    href === undefined ? "" : `<a class="pop-link" href="${esc(href)}">More in the glossary</a>`;
  const body = `<span class="pop-title">${esc(term)}</span><span class="pop-text">${esc(definition)}</span>${more}`;
  return `<button type="button" class="term" popovertarget="${esc(popId)}">${esc(term)}</button>${popover({ id: popId, label: `Definition: ${term}`, body, kind: "term" })}`;
}
