// The Budget tab's "Budget and spending so far" (data/budgets/<id>/execution.json): how much of
// each year's budget the government has spent, from its own dataset that holds both, with the
// year, the date the data runs to and the funds counted always stated. Side by side on a wide
// screen: the latest year (marked in progress while it is) and the last year that ended. A year
// or an agency the data leaves out is said in words, never shown as zero; the percent is the
// source's spending over the source's budget figure, nothing of ours.
//
// Dense by design: the agency tables print plain figures, and each table has one receipt chip for
// the query it came from, so a 150-agency table doesn't carry 450 popovers.
import type {
  BudgetExecutionFile,
  ExecutionBudgetKind,
  ExecutionTable,
} from "../../schema/budgets.ts";
import { card, foldedNote } from "../ui/components/kit.ts";
import { sortTable, type SortRow } from "../ui/components/sort-table.ts";
import { figure } from "../ui/figure.ts";
import { date, money, percent, show } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { noteHtml } from "../ui/words.ts";
import type { SiteData } from "./data.ts";
import { extras } from "./extras-data.ts";
import { agencyPageFor } from "./agencies-paths.ts";
import type { Context } from "./place.ts";
import { chips, sourceChip, sourceRows } from "./receipts.ts";

/** What each kind of budget figure is, in a reader's words. */
export const BUDGET_KIND_WORDS: Record<ExecutionBudgetKind, string> = {
  adopted: "the budget as adopted",
  revised: "the budget as amended during the year",
  available: "all the spending authority the year has",
  unstated: "the source's budget figure (it doesn't say whether amendments are included)",
};

const SCOPE_NAME = {
  all_funds: "All funds",
  general_fund: "General Fund",
  non_general_fund: "Other funds",
} as const;

export const scopeName = (t: Pick<ExecutionTable, "scope">): string => SCOPE_NAME[t.scope];

/** "Fiscal 2027, in progress" or "Fiscal 2026, ended". */
export const yearStatus = (t: ExecutionTable): string =>
  `Fiscal ${t.fiscalYear}, ${t.status === "in_progress" ? "in progress" : "year ended"}`;

const shareText = (share: number | null): string =>
  share === null ? "Not computed" : percent(share);

const amountCell = (amount: number | null, what: string): string =>
  amount === null
    ? `<span class="muted">Not stated${what === "" ? "" : ` ${esc(what)}`}</span>`
    : esc(money(amount));

function docRows(data: SiteData, file: BudgetExecutionFile, docId: string): string | undefined {
  const doc = file.documents.find((d) => d.id === docId);
  return doc === undefined ? undefined : sourceRows(data, doc.sourceId, [], `${doc.title}.`);
}

function totalFigure(
  data: SiteData,
  file: BudgetExecutionFile,
  t: ExecutionTable,
  amount: number | null,
  what: string,
): string {
  if (amount === null) return `<span class="muted">Not stated</span>`;
  return figure({
    display: show({ kind: "value", amount }),
    label: `${what}, ${scopeName(t)}, ${yearStatus(t)}`,
    size: "small",
    receipt: docRows(data, file, t.total.doc),
    whyHref: "/methods/#missing",
  });
}

/** One year's agencies: a sortable table, with its totals and the date the data runs to. */
function yearPanel(
  c: Context,
  file: BudgetExecutionFile,
  t: ExecutionTable,
  other?: ExecutionTable,
): string {
  const data = c.data;
  const enc = t.columns.encumbered !== null;
  const unit =
    t.dimension === "fund" ? "fund" : c.file.place.kind === "city" ? "department" : "agency";
  const rows: SortRow[] = t.lines.map((l) => {
    const href = agencyPageFor(c, "budget", l.key);
    const name = href === null ? esc(l.name) : `<a href="${esc(href)}">${esc(l.name)}</a>`;
    return {
      name: l.name,
      cells: [
        name,
        amountCell(l.budget, ""),
        amountCell(l.spent, ""),
        ...(enc ? [amountCell(l.encumbered, "")] : []),
        esc(shareText(l.share)),
      ],
      values: { budget: l.budget, share: l.share },
    };
  });
  // Agencies in the other year's data and not in this one's: said, not shown as zero.
  const absent =
    other === undefined
      ? []
      : other.lines.filter((o) => !t.lines.some((l) => l.key === o.key)).map((o) => o.name);
  const id = `exec-${t.id}`;
  const total = `<p class="exec-total"><span>${esc(t.columns.budget.label)}: ${totalFigure(data, file, t, t.total.budget, "Budget")}</span> <span>${esc(t.columns.spent?.label ?? "Spent")}: ${totalFigure(data, file, t, t.total.spent, "Spent")}</span>${enc ? ` <span>${esc(t.columns.encumbered?.label ?? "Encumbered")}: ${totalFigure(data, file, t, t.total.encumbered, "Encumbered")}</span>` : ""} <span><strong>${esc(shareText(t.total.share))}</strong> spent</span></p>`;
  return `<div class="exec-year" id="${esc(id)}"><h3 class="exec-h">${esc(yearStatus(t))} <span class="badge${t.status === "in_progress" ? "" : " badge--included"}">${t.status === "in_progress" ? "In progress" : "Ended"}</span></h3><p class="cap">${esc(scopeName(t))} · data as of ${esc(date(t.asOf))}${t.status === "in_progress" ? ": spending so far, not the year's total" : ""}.</p>${total}${sortTable(
    {
      id: `${id}-table`,
      caption: `${t.title}, fiscal ${t.fiscalYear}`,
      columns: [
        { label: unit.charAt(0).toUpperCase() + unit.slice(1) },
        { label: "Budget", numeric: true },
        { label: "Spent", numeric: true },
        ...(enc ? [{ label: "Encumbered", numeric: true }] : []),
        { label: "% spent", numeric: true },
      ],
      rows,
      // Two orders, not three: a table under 60 rows draws every order in the page.
      sorts: [
        { id: "budget", label: "Largest budget" },
        { id: "share", label: "Share spent" },
      ],
      limit: { rows: 12, noun: `${unit === "agency" ? "agencies" : `${unit}s`}` },
      lazyOrders: true,
    },
  )}${absent.length === 0 ? "" : `<p class="cap">Not in fiscal ${t.fiscalYear}'s data: ${esc(absent.slice(0, 8).join(", "))}${absent.length > 8 ? `, and ${absent.length - 8} more` : ""}. They are left out, not counted as zero.</p>`}${chips(sourceChip(data, file.documents.find((d) => d.id === t.lines[0]?.doc)?.sourceId ?? "", `${t.title}, fiscal ${t.fiscalYear}`, [], undefined, `fiscal ${t.fiscalYear}`))}</div>`;
}

/**
 * Every year on file, one row each, a column group per scope, and the years the data leaves out
 * said in words under the table (a cell says "Not in the data", never a zero).
 */
function yearsTable(data: SiteData, file: BudgetExecutionFile): string {
  const tables = file.tables.filter((t) => t.dimension !== "program");
  const gaps = file.missing.filter((g) => g.what === "year");
  const years = [
    ...new Set([...tables.map((t) => t.fiscalYear), ...gaps.map((g) => g.fiscalYear)]),
  ].sort((a, b) => b - a);
  const scopes = (["all_funds", "general_fund", "non_general_fund"] as const).filter((sc) =>
    tables.some((t) => t.scope === sc),
  );
  const body = years
    .map((fy) => {
      const row = scopes.map((sc) => tables.find((x) => x.fiscalYear === fy && x.scope === sc));
      const lead = row.find((t) => t !== undefined);
      const status =
        lead === undefined
          ? `<span class="muted">Not in the data</span>`
          : lead.status === "in_progress"
            ? `In progress, as of ${esc(date(lead.asOf, "short"))}`
            : "Ended";
      // Plain figures: each year's receipt is its panel's, or the dataset chip below the table.
      const cells = row
        .map((t) =>
          t === undefined
            ? `<td class="st-num" colspan="3"><span class="muted">Not in the data</span></td>`
            : `<td class="st-num">${amountCell(t.total.budget, "")}</td><td class="st-num">${amountCell(t.total.spent, "")}</td><td class="st-num">${esc(shareText(t.total.share))}</td>`,
        )
        .join("");
      return `<tr><th scope="row">Fiscal ${fy}</th>${cells}<td>${status}</td></tr>`;
    })
    .join("");
  // Each reason once, with the years it covers.
  const reasons = new Map<string, number[]>();
  for (const g of gaps) reasons.set(g.reason, [...(reasons.get(g.reason) ?? []), g.fiscalYear]);
  const said = [...reasons]
    .map(([reason, ys]) => {
      const sorted = [...new Set(ys)].sort((a, b) => a - b);
      return `<li>Fiscal ${esc(sorted.join(", "))}: ${esc(reason)}</li>`;
    })
    .join("");
  const meta = file.documents.find((d) => d.id === "metadata");
  const chip =
    meta === undefined
      ? ""
      : sourceChip(
          data,
          meta.sourceId,
          "Budget and spending by year",
          [],
          "Each year's totals are the sums the publisher's portal computed for that year's rows; each year's queries are with its table above and in this page's sources.",
          "every year",
        );
  const groupHeads = scopes
    .map((sc) => `<th scope="colgroup" colspan="3" class="st-num">${esc(SCOPE_NAME[sc])}</th>`)
    .join("");
  const subHeads = scopes
    .map(
      () =>
        `<th scope="col" class="st-num">Budget</th><th scope="col" class="st-num">Spent</th><th scope="col" class="st-num">% spent</th>`,
    )
    .join("");
  return `<h3 class="exec-h">Every year on file</h3><div class="st-wrap" tabindex="0" role="region" aria-label="Budget and spending by year"><table class="st-table exec-years"><caption class="sr">Budget and spending by fiscal year</caption><thead><tr><td></td>${groupHeads}<td></td></tr><tr><th scope="col">Year</th>${subHeads}<th scope="col">Status</th></tr></thead><tbody>${body}</tbody></table></div>${said === "" ? "" : `<ul class="cap exec-gaps">${said}</ul>`}${chips(chip)}`;
}

/** Two year panels side by side on a wide screen, stacked on a phone, with room between tables. */
const pair = (a: string, b: string): string => `<div class="g2 exec-pair">${a}${b}</div>`;

/** The scope the agency panels show: all funds where the source has it, else the General Fund. */
function leadScope(file: BudgetExecutionFile): ExecutionTable["scope"] | null {
  const dept = file.tables.filter((t) => t.dimension !== "program" && t.columns.spent !== null);
  if (dept.length === 0) return null;
  return dept.some((t) => t.scope === "all_funds") ? "all_funds" : (dept[0]?.scope ?? null);
}

/** The programs card: the latest program table, by program within each agency. */
function programsCard(c: Context, file: BudgetExecutionFile): string {
  const t = file.tables
    .filter((x) => x.dimension === "program")
    .sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
  if (t === undefined) return "";
  const spent = t.columns.spent !== null;
  const unit = c.file.place.kind === "city" ? "Department" : "Agency";
  const rows: SortRow[] = t.lines.map((l) => ({
    name: l.name,
    cells: [
      esc(l.name),
      esc(l.parent?.name ?? ""),
      amountCell(l.budget, ""),
      ...(spent ? [amountCell(l.spent, ""), esc(shareText(l.share))] : []),
    ],
    values: { budget: l.budget, share: l.share },
  }));
  return card({
    id: "budget-programs",
    title: "Budget by program",
    cap: `${esc(t.title)}, ${esc(yearStatus(t).toLowerCase())}: ${esc(money(t.total.budget ?? 0))} in ${esc(String(t.lines.length))} programs; data as of ${esc(date(t.asOf))}.${spent ? "" : " The source publishes no spending by program, so only the budget is shown."}`,
    body: sortTable({
      id: "budget-programs-table",
      caption: `${t.title}, fiscal ${t.fiscalYear}`,
      columns: [
        { label: "Program" },
        { label: unit },
        { label: "Budget", numeric: true },
        ...(spent
          ? [
              { label: "Spent", numeric: true },
              { label: "% spent", numeric: true },
            ]
          : []),
      ],
      rows,
      sorts: spent
        ? [
            { id: "budget", label: "Largest budget" },
            { id: "share", label: "Share spent" },
            { id: "name", label: "Name" },
          ]
        : [
            { id: "budget", label: "Largest budget" },
            { id: "name", label: "Name" },
          ],
      limit: { rows: 15, noun: "programs" },
      lazyOrders: true,
    }),
    foot: chips(
      sourceChip(
        c.data,
        file.documents.find((d) => d.id === t.lines[0]?.doc)?.sourceId ?? "",
        `${t.title}, fiscal ${t.fiscalYear}`,
        [],
        undefined,
        `programs, fiscal ${t.fiscalYear}`,
      ),
    ),
  });
}

/** What the figures are, and how they compare with a second published figure. */
function aboutNote(file: BudgetExecutionFile): string {
  const lead = file.tables.find((t) => t.columns.spent !== null) ?? file.tables[0];
  if (lead === undefined) return "";
  const def = (label: string, d: string | null) =>
    `<li><strong>${esc(label)}</strong>: ${d === null ? "the source names this column without defining it." : `“${esc(d)}”`}</li>`;
  const cols = [lead.columns.budget, lead.columns.spent, lead.columns.encumbered]
    .filter((x) => x !== null)
    .map((x) => def(x.label, x.definition))
    .join("");
  const comps = file.reconciliations
    .map((r) => {
      const t = file.tables.find((x) => x.id === r.table);
      const what =
        r.measure === "budget"
          ? "budget"
          : r.withEncumbered
            ? "spending plus encumbrances"
            : "spending";
      return `<li>Fiscal ${r.fiscalYear}, ${esc(t === undefined ? "" : scopeName(t))} ${esc(what)}: ${esc(money(r.ours, { style: "exact" }))} here; ${esc(r.other.label)}: ${esc(money(r.other.amount, { style: "exact" }))}. ${r.difference === 0 ? "The same to the dollar." : `A difference of ${esc(money(Math.abs(r.difference), { style: "exact" }))} (${esc(percent(Math.abs(r.share)))}).`}<ul>${r.explanation.map((e) => `<li>${noteHtml(e)}</li>`).join("")}</ul></li>`;
    })
    .join("");
  return foldedNote({
    title: "What these figures are",
    summary: `<p>${esc(file.publisher)}'s own dataset, ${esc(file.dataset.title)}: ${esc(BUDGET_KIND_WORDS[lead.budgetKind])}, beside what was spent. The percent is the second divided by the first; nothing else is added or estimated. These figures are not compared with the budget books above or with Census.</p>`,
    more: "Definitions and checks against other records",
    details: `<p>The source's columns, in its own words:</p><ul>${cols}</ul>${comps === "" ? "" : `<p>Checked against a second published figure:</p><ul>${comps}</ul>`}${file.notes.length === 0 ? "" : `<ul>${file.notes.map((n) => `<li>${noteHtml(n)}</li>`).join("")}</ul>`}<p><a href="${esc(file.dataset.url)}">The dataset on the publisher's portal</a>.</p>`,
  });
}

/** The Budget tab's section; empty for a place that doesn't publish budget against actual. */
export function executionSection(c: Context): string {
  const file = extras(c.data, c.file).execution;
  if (file === null) return "";
  const scope = leadScope(file);
  const lead =
    scope === null
      ? []
      : file.tables
          .filter((t) => t.dimension !== "program" && t.scope === scope)
          .sort((a, b) => b.fiscalYear - a.fiscalYear);
  const latest = lead[0];
  const ended = lead.find((t) => t.status === "ended" && t !== latest);
  const panels =
    latest === undefined
      ? ""
      : pair(
          yearPanel(c, file, latest, ended),
          ended === undefined ? "" : yearPanel(c, file, ended, latest),
        );
  const spending =
    latest === undefined
      ? ""
      : card({
          id: "spending-so-far",
          title: "Budget and spending so far",
          cap: `How much of each year's budget ${esc(c.file.place.kind === "city" ? `the ${c.govNoun}` : "the state government")} has spent, from ${esc(file.publisher)}'s own data. Each year names the funds it counts and the date its data runs to.`,
          body: `${panels}${yearsTable(c.data, file)}`,
        });
  return `${spending}${programsCard(c, file)}${aboutNote(file)}`;
}
