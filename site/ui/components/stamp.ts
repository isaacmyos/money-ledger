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
  const text = `Data through ${esc(through)}<span class="stamp-sep" aria-hidden="true">·</span>Updated ${when}`;
  const body = href === undefined ? text : `<a href="${esc(href)}">${text}</a>`;
  return `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span>${body}</p>`;
}
