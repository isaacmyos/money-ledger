// One popover pattern for every "tap for detail": exact figures, receipts and glossary terms.
// Built on the native popover attribute, so opening, light dismiss and Escape work without
// JavaScript. interactions.ts only positions it beside the button that opened it; on phones
// CSS turns it into a bottom sheet.
//
// Popovers are built from <span>s so they are valid inside a paragraph (a glossary term in prose):
// a <div> there would make the HTML parser close the paragraph early.
import { cx, esc } from "./html.ts";
import { icon } from "./icons.ts";

export interface PopoverProps {
  id: string;
  /** Accessible name of the popover, e.g. "Source for this number". */
  label: string;
  /** Trusted HTML for the popover body. Phrasing content only: spans and links, no divs. */
  body: string;
  kind: "figure" | "receipt" | "term";
}

export function popover({ id, label, body, kind }: PopoverProps): string {
  return `<span class="${cx("pop", `pop--${kind}`)}" id="${esc(id)}" popover role="dialog" aria-label="${esc(label)}"><span class="pop-body">${body}</span><button type="button" class="pop-close" popovertarget="${esc(id)}" popovertargetaction="hide">${icon("close")}<span class="sr">Close</span></button></span>`;
}
