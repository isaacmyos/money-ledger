// The receipt behind a number: a small chip that opens the source's details.
// Every figure on the site can show where it came from. The same rows also appear under an exact
// figure (figure({ receipt })), so tapping a number shows its value and its source together.
import type { SourceRef, StampedSource } from "../../../schema/types.ts";
import { BASIS_WORDS, updatedSinceRetrieved } from "../../../shared/source-updated.ts";
import { date, dateWords } from "../format.ts";
import { cleanText, esc, stableId } from "../html.ts";
import { icon } from "../icons.ts";
import { popover } from "../popover.ts";
import { noteHtml } from "../words.ts";

export interface ReceiptProps {
  source: StampedSource;
  ref: SourceRef;
  /** What the number is: "Police spending, fiscal 2024". */
  field: string;
  /** Chip text, kept short: "Census, 2024". Defaults to "Source". */
  short?: string | undefined;
  id?: string | undefined;
}

function row(key: string, value: string): string {
  return `<span class="pop-row"><span class="pop-key">${esc(key)}</span><span class="pop-val">${value}</span></span>`;
}

/**
 * The source's name, table, lines, fingerprint, note and link, as phrasing content for a popover.
 * Receipts that point to a mapping table must be resolved (items filled in) before they get here.
 */
/**
 * When the publisher last updated the source, in words: "December 20, 2026 (data portal's
 * record)", "Not stated by the publisher", and "after we retrieved it" when that is so.
 */
export function updatedWords(source: StampedSource): string {
  const u = source.sourceUpdated;
  if (u.date === null) return "Not stated by the publisher";
  const after = updatedSinceRetrieved(u, source.retrieved) ? ", after we retrieved it" : "";
  return `${dateWords(u.date)} (${BASIS_WORDS[u.basis]}${after})`;
}

/**
 * The source's links: the publisher's page for it, and the file or API address we read, once
 * when they are the same.
 */
export function sourceLinks(source: StampedSource, cls = "pop-link"): string {
  // The arrow is drawn by CSS (.ext::after): a page with hundreds of receipts carried the same
  // inline icon twice in each.
  const link = (href: string, text: string) =>
    `<a class="${cls} ext" href="${esc(href)}">${text}</a>`;
  const page = source.page === null ? "" : link(source.page, "View source page");
  const file = source.page === source.url ? "" : link(source.url, "File");
  return [page, file].filter((x) => x !== "").join(" ");
}

export function receiptBody(source: StampedSource, ref: SourceRef): string {
  const fingerprint =
    source.sha256 === null
      ? "Not recorded yet"
      : `<span class="mono" title="${esc(source.sha256)}">${esc(source.sha256.slice(0, 12))}</span>`;
  const rows = [
    row("Table", noteHtml(cleanText(source.dataset), { urls: false })),
    row("Covers", esc(String(source.coversYear))),
    ref.items.length === 0
      ? ""
      : row(ref.items.length === 1 ? "Line" : "Lines", esc(ref.items.join(", "))),
    row("Updated by publisher", esc(updatedWords(source))),
    row("Retrieved", esc(date(source.retrieved))),
    row("Fingerprint", fingerprint),
    row("Reuse", esc(source.terms)),
  ].join("");
  const note =
    ref.note === undefined
      ? ""
      : `<span class="pop-text">${noteHtml(cleanText(ref.note), { urls: false })}</span>`;
  return `<span class="pop-title">${esc(source.name)}</span>
<span class="pop-rows">${rows}</span>${note}
<span class="pop-links">${sourceLinks(source)}</span>`;
}

export function receiptChip({ source, ref, field, short, id }: ReceiptProps): string {
  const popId = id ?? stableId("receipt", source.id, field, ref.items.join(","));
  const body = `<span class="pop-label">${esc(field)}</span>
${receiptBody(source, ref)}`;
  return `<button type="button" class="chip" popovertarget="${esc(popId)}">${icon("source")}<span>${esc(short ?? "Source")}</span><span class="sr">: where ${esc(field)} comes from</span></button>${popover({ id: popId, label: `Source for ${field}`, body, kind: "receipt" })}`;
}
