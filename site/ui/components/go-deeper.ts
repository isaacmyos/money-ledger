// A quiet card that points to a deeper site for this place: one line on what is there, and the
// whole card is the link (the link's hit area is stretched over the card). Used where an in-depth
// site exists; site/pages/deep-links.ts says which places have one.
import { esc, type HeadingLevel } from "../html.ts";
import { icon } from "../icons.ts";

export interface GoDeeperProps {
  /** The other site's name: "Minnesota Money Ledger". */
  name: string;
  href: string;
  /** One plain line on what is there. */
  line: string;
  level?: HeadingLevel;
}

export function goDeeper(p: GoDeeperProps): string {
  const h = p.level ?? 2;
  return `<aside class="card go-deeper" aria-label="Go deeper">
<p class="go-deeper-kicker">Go deeper</p>
<h${h} class="card-title"><a class="go-deeper-link" href="${esc(p.href)}">${esc(p.name)}${icon("external", "icon go-deeper-icon")}</a></h${h}>
<p class="go-deeper-line">${esc(p.line)}</p>
</aside>`;
}
