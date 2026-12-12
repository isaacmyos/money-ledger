// A table the reader can sort by name or by any figure, without JavaScript: the rows are rendered
// once per order, and a radio choice shows one order through CSS (:has), as the map's list does.
// The first order is the default, and figures sort largest first with ties by name, so no order
// is a ranking we chose. Wide tables scroll inside their own frame on a phone.
import { cx, esc } from "../html.ts";

/** At most four orders: the stylesheet has a rule for each. */
export const MAX_SORTS = 4;

export interface SortColumn {
  label: string;
  /** Right-aligned figures. */
  numeric?: boolean;
}

export interface SortRow {
  /** Plain text the "name" order uses. */
  name: string;
  /** Trusted HTML, one per column; the first is the row's header cell. */
  cells: readonly string[];
  /** Figures by sort id; null sorts last. */
  values: Readonly<Record<string, number | null>>;
  /** Trusted HTML spanning every column after the first, for a row with no figures. */
  note?: string | undefined;
}

export interface SortTableProps {
  id: string;
  caption: string;
  columns: readonly SortColumn[];
  rows: readonly SortRow[];
  /** The orders offered, first is the default; "name" sorts by name, any other id by its value. */
  sorts: readonly { id: string; label: string }[];
}

/** Plain code-unit order, so a list never depends on the machine's locale. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function ordered(rows: readonly SortRow[], by: string): SortRow[] {
  if (by === "name") return [...rows].sort((a, b) => cmp(a.name, b.name));
  return [...rows].sort((a, b) => {
    const x = a.values[by] ?? null;
    const y = b.values[by] ?? null;
    if (x === null || y === null) return x === y ? cmp(a.name, b.name) : x === null ? 1 : -1;
    return y - x || cmp(a.name, b.name);
  });
}

export function sortTable(p: SortTableProps): string {
  if (p.sorts.length === 0 || p.sorts.length > MAX_SORTS)
    throw new RangeError(`A sort table offers 1 to ${MAX_SORTS} orders, got ${p.sorts.length}`);
  const num = (i: number) => p.columns[i]?.numeric === true;
  const row = (r: SortRow): string => {
    const [head = "", ...rest] = r.cells;
    const cells =
      r.note === undefined
        ? rest.map((c, i) => `<td class="${cx(num(i + 1) && "st-num")}">${c}</td>`).join("")
        : `<td class="st-note" colspan="${p.columns.length - 1}">${r.note}</td>`;
    return `<tr><th scope="row">${head}</th>${cells}</tr>`;
  };
  const name = `${p.id}-sort`;
  const choices = p.sorts
    .map(
      (s, i) =>
        `<label><input class="st-opt-${i}" type="radio" name="${esc(name)}" value="${esc(s.id)}"${i === 0 ? " checked" : ""}><span>${esc(s.label)}</span></label>`,
    )
    .join("");
  const bodies = p.sorts
    .map((s, i) => `<tbody class="st-by-${i}">${ordered(p.rows, s.id).map(row).join("")}</tbody>`)
    .join("\n");
  const heads = p.columns
    .map(
      (c) => `<th scope="col" class="${cx(c.numeric === true && "st-num")}">${esc(c.label)}</th>`,
    )
    .join("");
  return `<div class="st" id="${esc(p.id)}">
<fieldset class="st-sort"><legend class="st-sort-label">Sort by</legend><div class="segmented st-sort-options">${choices}</div></fieldset>
<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(p.caption)}"><table class="st-table">
<caption class="sr">${esc(p.caption)}</caption>
<thead><tr>${heads}</tr></thead>
${bodies}
</table></div>
</div>`;
}
