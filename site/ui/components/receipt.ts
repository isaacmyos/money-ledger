// The receipt behind a number: a small chip that opens the source's details.
// Every figure on the site can show where it came from.
import type { Source, SourceRef } from "../../../schema/types.ts";
import { date } from "../format.ts";
import { esc, stableId } from "../html.ts";
import { icon } from "../icons.ts";
import { popover } from "../popover.ts";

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

export function receiptChip({ source, ref, field, short, id }: ReceiptProps): string {
  const popId = id ?? stableId("receipt", source.id, field, ref.items.join(","));
  const fingerprint =
    source.sha256 === null
      ? "Not recorded yet"
      : `<span class="mono" title="${esc(source.sha256)}">${esc(source.sha256.slice(0, 12))}</span>`;
  const rows = [
    row("Table", esc(source.dataset)),
    row("Covers", esc(String(source.coversYear))),
    ref.items.length === 0
      ? ""
      : row(ref.items.length === 1 ? "Line" : "Lines", esc(ref.items.join(", "))),
    row("Retrieved", esc(date(source.retrieved))),
    row("Fingerprint", fingerprint),
    row("Reuse", esc(source.terms)),
  ].join("");
  const note = ref.note === undefined ? "" : `<span class="pop-text">${esc(ref.note)}</span>`;
  const body = `<span class="pop-label">${esc(field)}</span>
<span class="pop-title">${esc(source.name)}</span>
<span class="pop-rows">${rows}</span>${note}
<a class="pop-link" href="${esc(source.url)}">Open the source${icon("external")}</a>`;
  return `<button type="button" class="chip" popovertarget="${esc(popId)}">${icon("source")}<span>${esc(short ?? "Source")}</span><span class="sr">: where ${esc(field)} comes from</span></button>${popover({ id: popId, label: `Source for ${field}`, body, kind: "receipt" })}`;
}
