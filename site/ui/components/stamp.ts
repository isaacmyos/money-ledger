// "Data through fiscal 2024 · Updated December 11, 2026". Tells readers how fresh a page is.
import { date } from "../format.ts";
import { esc } from "../html.ts";

export interface StampProps {
  /** Already formatted: "fiscal 2024". */
  through: string;
  /** ISO date the data was last refreshed. */
  updated: string;
  /** Where the update history lives. */
  href?: string | undefined;
}

export function dataStamp({ through, updated, href }: StampProps): string {
  const when = `<time datetime="${esc(updated.slice(0, 10))}">${esc(date(updated))}</time>`;
  // Each half stays on one line; on a narrow screen the second half wraps as a whole.
  const text = `<span class="stamp-part">Data through ${esc(through)}</span><span class="stamp-sep" aria-hidden="true">·</span><span class="stamp-part">Updated ${when}</span>`;
  // Without a link the halves still need a wrapper, or the second can't wrap (2px wider than a
  // 390px phone on /corrections/, review crawl).
  const body = href === undefined ? `<span>${text}</span>` : `<a href="${esc(href)}">${text}</a>`;
  return `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span>${body}</p>`;
}
