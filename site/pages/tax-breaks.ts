// A state's Tax breaks page, under its Revenue tab (/<state>/revenue/tax-breaks/), for each state
// whose tax expenditure report is built (data/tax-breaks/<fips>.json, schema/tax-breaks.ts,
// docs/tax-breaks-method.md): the report, its own definitions quoted, its own words on adding
// estimates, and every tax break it lists, tax by tax, with its estimate for each year.
//
// Nothing is added here. A total appears only where the report prints one, beside its caveat;
// where the report says its estimates can't be summed, the page says so and sums nothing. Reports
// of different states are never added or compared: their definitions differ.
import type { TaxBreakRow, TaxBreaksFile, TaxBreakTable } from "../../schema/tax-breaks.ts";
import { card, grid, note, pageHead, stack } from "../ui/components/kit.ts";
import { count, dateWords, money } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { seeIt } from "./gap-tabs.ts";
import type { Context, SubPage } from "./place.ts";
import { chips, sourceChip } from "./receipts.ts";
import {
  cellText,
  leadColumn,
  rowAnchor,
  smallWords,
  taxBreakCount,
  taxBreaksFile,
  taxBreaksGap,
  taxBreaksHref,
} from "./tax-breaks-data.ts";
import { itemAt, lastOf } from "../../shared/must.ts";

const NOT_ADDED =
  "Each estimate is the revenue one tax break is expected to forgo on its own, all else held equal. The estimates aren't added up here, and reports of different states are never added or compared: each state defines tax breaks its own way.";

const READING: Record<TaxBreaksFile["report"]["reading"], string> = {
  spreadsheet: "Read cell by cell from the department's own spreadsheet.",
  html: "Read cell by cell from the report's own web tables.",
  pdf: "Read from the text of the report's PDF.",
};

function head(t: TaxBreakTable): string {
  const cols = t.columns
    .map(
      (c) =>
        `<th scope="col" class="st-num">${esc(c.key)}${c.forecast && !/forecast/i.test(c.key) ? `<span class="st-sub">Projected</span>` : ""}</th>`,
    )
    .join("");
  return `<thead><tr><th scope="col">Tax break</th>${cols}</tr></thead>`;
}

function line(f: TaxBreaksFile, t: TaxBreakTable, r: TaxBreakRow, i: number): string {
  const ref = r.ref === null ? "" : `<span class="st-sub">${esc(r.ref)}</span>`;
  const cells = r.values
    .map(
      (v) =>
        `<td>${typeof v === "number" ? esc(cellText(f, v)) : `<span class="muted">${esc(cellText(f, v))}</span>`}</td>`,
    )
    .join("");
  return `<tr id="${esc(rowAnchor(t, i))}"><th scope="row">${esc(r.name)}${ref}</th>${cells}</tr>`;
}

/** One tax's table, its lines under the report's own headings. */
function taxCard(f: TaxBreaksFile, t: TaxBreakTable): string {
  const span = t.columns.length + 1;
  // Each of the report's headings is its own row group, its heading the group's first row.
  const groups: { name: string | null; rows: string[] }[] = [];
  t.rows.forEach((r, i) => {
    const last = groups.at(-1);
    if (last === undefined || last.name !== r.group) groups.push({ name: r.group, rows: [] });
    lastOf(groups).rows.push(line(f, t, r, i));
  });
  const body = groups
    .map(
      (g) =>
        `<tbody>${g.name === null ? "" : `<tr><th scope="rowgroup" colspan="${span}">${esc(g.name)}</th></tr>`}${g.rows.join("")}</tbody>`,
    )
    .join("");
  const printed =
    t.printed.length === 0
      ? ""
      : `<p class="cap">Subtotals the report prints, not repeated in the table: ${t.printed
          .map(
            (p) =>
              `${esc(p.label)}, ${esc(cellText(f, itemAt(p.values, leadColumn(t))))} in ${esc(itemAt(t.columns, leadColumn(t)).key)}`,
          )
          .join("; ")}.</p>`;
  return card({
    id: `tax-${t.id}`,
    title: t.tax,
    level: 2,
    cap: `${esc(t.title)}. ${esc(count(t.rows.length))} ${t.rows.length === 1 ? "line" : "lines"}. ${t.columns.map((c) => `${esc(c.key)}: ${esc(c.label)}`).join("; ")}.`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(`${t.tax}: tax breaks`)}"><table class="st-table gr-table"><caption class="sr">${esc(`${t.tax}: each tax break's estimate, by year`)}</caption>${head(t)}${body}</table></div>${printed}`,
  });
}

function reportCard(c: Context, f: TaxBreaksFile): string {
  const r = f.report;
  const differs = f.checks.filter((x) => x.differs !== null);
  const checked =
    f.checks.length === 0
      ? r.reading === "pdf"
        ? ""
        : "The report prints no totals to check its lines against."
      : `Checked against the report's own printed totals: ${count(f.checks.length - differs.length)} of ${count(f.checks.length)} match${differs.length === 0 ? "" : `; where one doesn't, the difference is in the report's own arithmetic: ${differs.map((d) => d.differs).join(" ")}`}.`;
  const rows = [
    ["Report", `<a href="${esc(r.pageUrl)}">${esc(r.title)}</a>`],
    ["Published by", esc(r.publisher)],
    ["Edition", `${r.edition}${r.published === null ? "" : `, ${esc(dateWords(r.published))}`}`],
    [
      "Lines",
      `${esc(count(taxBreakCount(f)))} in ${esc(count(f.tables.length))} ${f.tables.length === 1 ? "tax" : "taxes"}`,
    ],
    ["Units", esc(r.unit)],
    [
      "Marks",
      `“${esc(smallWords(f))}”: ${esc(r.small ?? "below the report's floor")}. “No estimate”: the report gives none. “Not in effect”: not in law that year, or not applicable. “In another line”: counted in another tax break's estimate.`,
    ],
    ["How it was read", `${esc(READING[r.reading])} ${esc(checked)}`],
  ];
  return card({
    title: "The report",
    level: 2,
    body: `<dl class="notes">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`,
    foot: chips(
      ...f.sourceIds.map((id) =>
        sourceChip(c.data, id, "Tax expenditure report", [], undefined, "tax breaks"),
      ),
    ),
  });
}

function definitionsCard(f: TaxBreaksFile): string {
  const r = f.report;
  const items = [
    ...r.definitions.map((d) => [d.term, d.quote, d.where] as const),
    [
      r.totals.stated ? "The report's total" : "Adding estimates",
      r.totals.quote,
      r.totals.where,
    ] as const,
  ];
  const stated =
    f.statedTotals.length === 0
      ? ""
      : `<p class="cap">${f.statedTotals
          .map(
            (t) =>
              `The report states one total: ${esc(t.label)}, ${esc(money(t.amount, { words: true }))} (${esc(t.where)}), with the caveat above.`,
          )
          .join(" ")}</p>`;
  return card({
    title: "In the report's own words",
    level: 2,
    body: `<dl class="notes">${items.map(([term, quote, where]) => `<dt>${esc(term)}</dt><dd><q>${esc(quote)}</q> <span class="muted">(${esc(where)})</span></dd>`).join("")}</dl>${stated}`,
  });
}

/** The page under a state's Revenue tab, in the state government's scope, where it has a report. */
export function taxBreaksPage(c: Context): SubPage | null {
  if (c.file.place.kind !== "state" || c.scope !== "state_government") return null;
  const f = taxBreaksFile(c.data, c.file.place.id);
  if (f === null) return null;
  const crumbs = `<nav class="pe-crumbs" aria-label="Breadcrumb"><ol><li><a href="/${esc(c.file.place.slug)}/revenue/">Where it comes from</a></li><li><span aria-current="page">Tax breaks</span></li></ol></nav>`;
  const jump = `<nav aria-label="Taxes in the report"><p class="cap">${f.tables
    .map((t) => `<a href="#tax-${esc(t.id)}">${esc(t.tax)}</a> (${esc(count(t.rows.length))})`)
    .join(" · ")} · <a href="#tb-report">About the report and its words</a></p></nav>`;
  const body = `<div class="pe"><div class="gr">${crumbs}${pageHead({
    title: "Tax breaks",
    sub: `The revenue ${esc(c.name)}'s state taxes give up through exemptions, exclusions, deductions, credits and special rates, as the state estimates it in its own tax expenditure report, ${esc(f.report.title)}. ${esc(NOT_ADDED)}`,
  })}${stack(
    // The tax breaks come first, so the first table is on the first screen; the report's details
    // and its definitions follow them (the jump line links there).
    jump,
    ...f.tables.map((t) => taxCard(f, t)),
    `<div id="tb-report">${grid(2, reportCard(c, f), definitionsCard(f))}</div>`,
    f.notes.length === 0
      ? ""
      : note(
          `<ul>${f.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`,
          "Notes on this report",
        ),
  )}</div></div>`;
  return {
    path: taxBreaksHref(c).slice(1, -1),
    title: "Tax breaks",
    description: `Every tax break in ${c.name}'s tax expenditure report (${f.report.title}), with the revenue each is estimated to forgo by year, in the report's own words. Never added up.`,
    body,
  };
}

/** The Revenue tab's line: a link to the page, or why the state's report isn't here. */
export function taxBreaksLine(c: Pick<Context, "data" | "file" | "scope">): string {
  if (c.file.place.kind !== "state" || c.scope !== "state_government") return "";
  const f = taxBreaksFile(c.data, c.file.place.id);
  if (f !== null)
    return `<p class="cap gr-link"><a href="${esc(taxBreaksHref(c))}">Tax breaks</a>: ${esc(count(taxBreakCount(f)))} exemptions, credits, deductions and other tax breaks in ${esc(f.report.title)}, with the revenue each is estimated to forgo, in the report's own words. Never added up.</p>`;
  const gap = taxBreaksGap(c.data, c.file.place.id);
  return gap === undefined
    ? `<p class="cap gr-link">Tax breaks: ${esc(c.file.place.name)}'s tax expenditure report hasn't been added to this site yet.</p>`
    : `<p class="cap gr-link">Tax breaks aren't on this site: ${esc(gap.text)}${gap.links.length === 0 ? "" : ` ${seeIt(gap).replace(/^<p>|<\/p>$/g, "")}`}</p>`;
}
