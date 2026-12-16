// One popover pattern for every "tap for detail": exact figures, receipts and glossary terms.
// Built on the native popover attribute, so opening, light dismiss and Escape work without
// JavaScript. interactions.ts only positions it beside the button that opened it; on phones
// CSS turns it into a bottom sheet.
//
// Popovers are built from <span>s so they are valid inside a paragraph (a glossary term in prose):
// a <div> there would make the HTML parser close the paragraph early.
import { cx, esc } from "./html.ts";

export interface PopoverProps {
  id: string;
  /** Accessible name of the popover, e.g. "Source for this number". */
  label: string;
  /** Trusted HTML for the popover body. Phrasing content only: spans and links, no divs. */
  body: string;
  kind: "figure" | "receipt" | "term";
}

// The close button's ✕ is drawn by CSS (.pop-close::before and ::after), not an inline SVG: a
// page with hundreds of exact figures carried the same icon hundreds of times.
export function popover({ id, label, body, kind }: PopoverProps): string {
  return `<span class="${cx("pop", `pop--${kind}`)}" id="${esc(id)}" popover role="dialog" aria-label="${esc(label)}"><span class="pop-body">${body}</span><button type="button" class="pop-close" popovertarget="${esc(id)}" popovertargetaction="hide"><span class="sr">Close</span></button></span>`;
}

const POP_OPEN = '<span class="pop ';
const POP_ID = /^<span class="pop [^"]*" id="([^"]+)"/;
const CLOSE_END = "</button></span>";

/**
 * Takes every popover out of a page's HTML and returns them once each, to be placed at the end
 * of the page. A popover opens in the top layer, so where it sits doesn't change how it looks;
 * but one inside something hidden can't open at all: a sort table's other orders (each a
 * display:none tbody), or a hero chart's other views. The same figure shown twice on a page
 * (the hero number and its KPI tile) also had two elements with one id; now it has one, and
 * both buttons open the copy that carries the receipt.
 */
export function liftPopovers(html: string): { html: string; popovers: string } {
  const kept = new Map<string, string>();
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const start = html.indexOf(POP_OPEN, from);
    if (start < 0) break;
    const id = POP_ID.exec(html.slice(start, start + 200))?.[1];
    if (id === undefined)
      throw new Error(`A popover without an id: ${html.slice(start, start + 80)}`);
    // Every popover ends with its own close button (popover() above), which names its id: a
    // popover nested in this one ends before it.
    const closeAt = html.indexOf(`popovertarget="${id}" popovertargetaction="hide">`, start);
    const endAt = closeAt < 0 ? -1 : html.indexOf(CLOSE_END, closeAt);
    if (endAt < 0) throw new Error(`An unclosed popover: ${html.slice(start, start + 80)}`);
    const end = endAt + CLOSE_END.length;
    const pop = html.slice(start, end);
    // The same figure shown twice (same label, same exact value, so the same id) may carry its
    // receipt in one place only: every button opens the fuller one.
    const first = kept.get(id);
    if (first === undefined || pop.length > first.length) kept.set(id, pop);
    out.push(html.slice(from, start));
    from = end;
  }
  if (from === 0) return { html, popovers: "" };
  out.push(html.slice(from));
  return { html: out.join(""), popovers: [...kept.values()].join("") };
}
