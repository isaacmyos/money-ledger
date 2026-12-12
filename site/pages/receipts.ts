// Receipts as HTML: a chip for a stat card, or rows under an exact figure. A figure whose receipt
// can't be found gets no chip rather than a wrong one; the build's source check fails long before.
import type { FinanceRecord, Source, SourceRef } from "../../schema/types.ts";
import { receiptBody, receiptChip } from "../ui/components/receipt.ts";
import { receiptOf, resolveReceipt, shortSource, type SiteData } from "./data.ts";

// A record's receipts appear on several pages (the Overview, the tabs, both scopes): each is built
// once per record and field (redesign §9: shared, memoized parts).
const rowsCache = new WeakMap<FinanceRecord, Map<string, string | undefined>>();

/** Rows for figure({ receipt }) and Part.receipt. */
export function receiptRows(
  data: SiteData,
  record: FinanceRecord,
  field: string,
): string | undefined {
  let byField = rowsCache.get(record);
  if (byField === undefined) {
    byField = new Map();
    rowsCache.set(record, byField);
  }
  if (byField.has(field)) return byField.get(field);
  const r = receiptOf(data, record, field);
  const html = r === null ? undefined : receiptBody(r.source, r.ref);
  byField.set(field, html);
  return html;
}

/** A chip for a record's field. `what` names the figure on the chip when several sit together. */
export function chip(
  data: SiteData,
  record: FinanceRecord,
  field: string,
  label: string,
  what?: string,
): string {
  const r = receiptOf(data, record, field);
  if (r === null) return "";
  const name = surveyName(r.source, record, field) ?? shortSource(r.source);
  const short = what === undefined ? name : `${name} · ${what}`;
  return receiptChip({ source: r.source, ref: r.ref, field: label, short });
}

/**
 * A Census finance survey year that isn't the record's fiscal year (a city whose year ends in
 * December is in the next year's survey) is named as both: "Census survey 2024 (fiscal 2023)".
 */
function surveyName(source: Source, record: FinanceRecord, field: string): string | null {
  if (field === "population" || !source.name.includes("Government Finances")) return null;
  if (source.coversYear === record.fiscalYear) return null;
  return `Census survey ${source.coversYear} (fiscal ${record.fiscalYear})`;
}

/** A chip for a source that isn't tied to one record field (federal files, flows). */
export function sourceChip(
  data: SiteData,
  sourceId: string,
  label: string,
  items: string[] = [],
  note?: string,
  what?: string,
): string {
  const ref: SourceRef = { sourceId, items };
  if (note !== undefined) ref.note = note;
  const r = resolveReceipt(data, label, ref);
  if (r === null) return "";
  const short = what === undefined ? shortSource(r.source) : `${shortSource(r.source)} · ${what}`;
  return receiptChip({ source: r.source, ref: r.ref, field: label, short });
}

/** Receipt rows for a source that isn't tied to one record field. */
export function sourceRows(
  data: SiteData,
  sourceId: string,
  items: string[] = [],
  note?: string,
): string | undefined {
  const source = data.sources.get(sourceId);
  if (source === undefined) return undefined;
  const ref: SourceRef = { sourceId, items };
  if (note !== undefined) ref.note = note;
  return receiptBody(source, ref);
}

/** Several chips in one row. */
export function chips(...items: string[]): string {
  const present = items.filter((c) => c !== "");
  return present.length === 0 ? "" : `<div class="row">${present.join("")}</div>`;
}
