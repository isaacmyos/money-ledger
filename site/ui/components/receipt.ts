// The receipt behind a number: a small chip that opens the source's details.
// Every figure on the site can show where it came from. The same rows also appear under an exact
// figure (figure({ receipt })), so tapping a number shows its value and its source together.
import type { Source, SourceRef } from "../../../schema/types.ts";
import { date } from "../format.ts";
import { esc, stableId } from "../html.ts";
import { icon } from "../icons.ts";
import { popover } from "../popover.ts";
import { noteHtml } from "../words.ts";

export interface ReceiptProps {
  source: Source;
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
/** Runs of spaces in a source's own text ("<sha256>  <path>") collapse, as HTML would show them. */
const squeeze = (t: string): string => t.replace(/ {2,}/g, " ");

export function receiptBody(source: Source, ref: SourceRef): string {
  const fingerprint =
    source.sha256 === null
      ? "Not recorded yet"
      : `<span class="mono" title="${esc(source.sha256)}">${esc(source.sha256.slice(0, 12))}</span>`;
  const rows = [
    row("Table", noteHtml(squeeze(source.dataset), { urls: false })),
    row("Covers", esc(String(source.coversYear))),
    ref.items.length === 0
      ? ""
      : row(ref.items.length === 1 ? "Line" : "Lines", esc(ref.items.join(", "))),
    row("Retrieved", esc(date(source.retrieved))),
    row("Fingerprint", fingerprint),
    row("Reuse", esc(source.terms)),
  ].join("");
  const note =
    ref.note === undefined
      ? ""
      : `<span class="pop-text">${noteHtml(squeeze(ref.note), { urls: false })}</span>`;
  return `<span class="pop-title">${esc(source.name)}</span>
<span class="pop-rows">${rows}</span>${note}
<a class="pop-link" href="${esc(source.url)}">Open the source${icon("external")}</a>`;
}

export function receiptChip({ source, ref, field, short, id }: ReceiptProps): string {
  const popId = id ?? stableId("receipt", source.id, field, ref.items.join(","));
  const body = `<span class="pop-label">${esc(field)}</span>
${receiptBody(source, ref)}`;
  return `<button type="button" class="chip" popovertarget="${esc(popId)}">${icon("source")}<span>${esc(short ?? "Source")}</span><span class="sr">: where ${esc(field)} comes from</span></button>${popover({ id: popId, label: `Source for ${field}`, body, kind: "receipt" })}`;
}
