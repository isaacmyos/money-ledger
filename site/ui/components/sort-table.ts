// A table the reader can sort by name or by any figure, without JavaScript: the rows are rendered
// once per order, and a radio choice shows one order through CSS (:has), as the map's list does.
// The first order is the default, and figures sort largest first with ties by name, so no order
// is a ranking we chose. Wide tables scroll inside their own frame on a phone.
import { cx, esc } from "../html.ts";
import { firstOf } from "../../../shared/must.ts";

/** At most four orders: the stylesheet has a rule for each. */
export const MAX_SORTS = 4;

/**
 * In a table that asks for it (`lazyOrders`), past this many rows only the first order is drawn
 * in the page; the others are each a list of row numbers that ui.js turns into rows when the
 * reader picks that order (interactions.ts, initSortOrders). Without JavaScript such a table keeps
 * its first order and offers no other, so it's for long tables whose other orders are a
 * convenience (the Payees tab's: a city with 900 departments made a page of 6 MB), never for one
 * whose sorting must work without JavaScript (the national findings tables).
 */
export const LAZY_ROWS = 60;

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
  /**
   * Show only the first rows of each order until the reader asks for all of them, as MN's site
   * shows the first 24 job titles: a checkbox under the table, so it works without JavaScript.
   * `noun` names the rows in the control ("Show all 118 agencies").
   */
  limit?: { rows: number; noun: string } | undefined;
  /** Past LAZY_ROWS rows, draw only the first order and let ui.js draw the others. */
  lazyOrders?: true | undefined;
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
  const cut = p.limit !== undefined && p.rows.length > p.limit.rows + 4 ? p.limit.rows : null;
  // Each row's cells are built once and reused in every order. The page frame keeps one copy of
  // each popover (popover.ts, liftPopovers), outside the orders that are hidden.
  const built = new Map<SortRow, string>();
  for (const r of p.rows) {
    const [head = "", ...rest] = r.cells;
    const cells =
      r.note === undefined
        ? rest.map((c, i) => `<td class="${cx(num(i + 1) && "st-num")}">${c}</td>`).join("")
        : `<td class="st-note" colspan="${p.columns.length - 1}">${r.note}</td>`;
    built.set(r, `<th scope="row">${head}</th>${cells}</tr>`);
  }
  const row = (r: SortRow, i: number): string =>
    `<tr${cut !== null && i >= cut ? ' class="st-x"' : ""}>${built.get(r) ?? ""}`;
  const name = `${p.id}-sort`;
  const lazy = p.lazyOrders === true && p.rows.length > LAZY_ROWS && p.sorts.length > 1;
  const choices = p.sorts
    .map(
      (s, i) =>
        `<label${lazy && i > 0 ? ' class="js-only"' : ""}><input class="st-opt-${i}" type="radio" name="${esc(name)}" value="${esc(s.id)}"${i === 0 ? " checked" : ""}><span>${esc(s.label)}</span></label>`,
    )
    .join("");
  const first = ordered(p.rows, firstOf(p.sorts).id);
  const at = new Map(first.map((r, i) => [r, i]));
  const bodies = p.sorts
    .map((s, i) =>
      i === 0 || !lazy
        ? `<tbody class="st-by-${i}">${(i === 0 ? first : ordered(p.rows, s.id)).map(row).join("")}</tbody>`
        : `<tbody class="st-by-${i}" data-order="${ordered(p.rows, s.id)
            .map((r) => at.get(r))
            .join(",")}"></tbody>`,
    )
    .join("\n");
  const more =
    cut === null || p.limit === undefined
      ? ""
      : `<label class="st-more"><input class="st-more-in" type="checkbox"><span class="st-more-off">Show all ${p.rows.length} ${esc(p.limit.noun)}</span><span class="st-more-on">Show the first ${cut}</span></label>`;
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
</table></div>${more}
</div>`;
}
