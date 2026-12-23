// Every source behind a place's pages, for its Sources tab: each receipt its data points to, with
// when the publisher last updated it, when we retrieved it, and links to the publisher's page and
// the file we read (docs/source-dates.md). Sortable by either date or by name.
import type { PlaceFile, StampedSource } from "../../schema/types.ts";
import { updatedSinceRetrieved } from "../../shared/source-updated.ts";
import { sortTable, type SortRow } from "../ui/components/sort-table.ts";
import { sourceLinks, updatedWords } from "../ui/components/receipt.ts";
import { date } from "../ui/format.ts";
import { cleanText, esc } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
import { budgetsOf } from "./extras-data.ts";

/** Every `sourceId` and `sourceIds` in a value, however deep: every schema names receipts so. */
function collectIds(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) {
    for (const v of value) collectIds(v, into);
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [k, v] of Object.entries(value)) {
    if (k === "sourceId" && typeof v === "string") into.add(v);
    else if (k === "sourceIds" && Array.isArray(v))
      for (const id of v)
        if (typeof id === "string") into.add(id);
        else if (typeof v === "object") collectIds(v, into);
  }
}

const memo = new WeakMap<PlaceFile, StampedSource[]>();

/** The receipts behind a place's figures, in every dataset the build loaded for it. */
export function placeSources(data: SiteData, file: PlaceFile): StampedSource[] {
  const known = memo.get(file);
  if (known !== undefined) return known;
  const id = file.place.id;
  const ids = new Set<string>();
  collectIds(file.records, ids);
  collectIds(file.responsibilities, ids);
  for (const files of data.extras?.layers.values() ?? []) collectIds(files.get(id), ids);
  collectIds(budgetsOf(data).get(id), ids);
  collectIds(data.flows.byPlace.get(id), ids);
  collectIds(data.findings.byPlace.get(id), ids);
  collectIds(data.cpi, ids);
  const list = [...ids]
    .map((s) => data.sources.get(s))
    .filter((s): s is StampedSource => s !== undefined);
  memo.set(file, list);
  return list;
}

/** A date as a number that sorts newest first: 2026-12-20 as 20261220, 2025-01 as 20250100. */
const sortable = (iso: string | null): number | null =>
  iso === null ? null : Number(`${iso}-00-00`.slice(0, 10).replace(/-/g, ""));

/** Words of a long dataset description, cut at a word near `max` characters. */
function clip(text: string, max = 100): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20))}…`;
}

/** The table of a place's sources, and how many the publisher updated after we retrieved them. */
export function sourcesTable(sources: readonly StampedSource[]): { html: string; since: number } {
  const rows: SortRow[] = sources.map((s) => ({
    name: `${s.name} ${s.dataset} ${s.id}`,
    cells: [
      `${esc(s.name)}<span class="st-sub">${esc(clip(cleanText(s.dataset)))} · covers ${s.coversYear}</span>`,
      esc(updatedWords(s)),
      esc(date(s.retrieved)),
      `<span class="src-links">${sourceLinks(s, "src-link")}</span>`,
    ],
    values: { updated: sortable(s.sourceUpdated.date), retrieved: sortable(s.retrieved) },
  }));
  const html = sortTable({
    id: "source-list",
    caption: "Every source, with the publisher's update and our retrieval",
    limit: { rows: 25, noun: "sources" },
    lazyOrders: true,
    columns: [
      { label: "Source" },
      { label: "Updated by publisher" },
      { label: "Retrieved" },
      { label: "Links" },
    ],
    rows,
    sorts: [
      { id: "updated", label: "Updated by publisher" },
      { id: "retrieved", label: "Retrieved" },
      { id: "name", label: "Name" },
    ],
  });
  const since = sources.filter((s) => updatedSinceRetrieved(s.sourceUpdated, s.retrieved)).length;
  return { html, since };
}
