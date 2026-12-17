// One page per agency the crosswalk joins (data/agencies/, agency-join.ts), under the Payees tab at
// /<place>/agencies/<slug>/: what the checkbook paid it each year and whom it paid, its lines in
// the latest budget, proposed beside adopted, its staff and pay, and the single-audit findings
// that name it, side by side on a wide screen. Each block says its own year and source; a layer
// the agency isn't in says so in one line and shows no figure.
import { MIN_LAYERS, type AgencyCrosswalk } from "../../schema/agencies.ts";
import type { BudgetLine, ExecutionLine } from "../../schema/budgets.ts";
import { BUDGET_KIND_WORDS } from "./budget-execution.ts";
import { INDIVIDUALS_LABEL } from "../../schema/checkbook.ts";
import type { Amount } from "../../schema/types.ts";
import { card, grid, kpis, note, nstats, pageHead, stack, type Kpi } from "../ui/components/kit.ts";
import { figure } from "../ui/figure.ts";
import { count, date, money, percent, show, wholeChange } from "../ui/format.ts";
import { esc as escape } from "../ui/html.ts";
import { agencyWords, capitalWord } from "./agency-words.ts";
import { layersWithData, placeAgencies, type AgencyFacts } from "./agency-join.ts";
import { agencyCrosswalk, agencyPageHref } from "./agencies-paths.ts";
import { extras, payrollScope } from "./extras-data.ts";
import { budgetRows, checkbookChip } from "./extra-tabs.ts";
import { findingsPath } from "./findings-words.ts";
import { agencyDepthCard } from "./findings-depth.ts";
import { agencyContractsCard } from "./contracts.ts";
import { agencyCapitalCard } from "./capital.ts";
import { agencyFilterHref, payeeLinks } from "./payees.ts";
import { agencyGlance, agencyHref, payrollChips } from "./payroll.ts";
import type { Context } from "./place.ts";
import { chips, sourceChip } from "./receipts.ts";
import { REPO_URL } from "../repo.ts";

/** Sources pad names with runs of spaces; a browser shows one. */
const esc = (text: string): string => escape(text.replace(/ {2,}/g, " "));
const v = (amount: number): Amount => ({ kind: "value", amount });
const fy = (y: number) => `fiscal ${y}`;
const and = (xs: readonly string[]) =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const quoted = (xs: readonly string[]) => and(xs.map((x) => `“${x.replace(/\s+/g, " ").trim()}”`));

/** Findings listed on the page; the Audits tab has every one. */
export const FINDINGS_SHOWN = 6;

export interface AgencyPage {
  path: string;
  title: string;
  description: string;
  body: string;
}

/** The agencies of a place that get a page: those with figures in two or more layers. */
export function pagedAgencies(c: Pick<Context, "data" | "file">): AgencyFacts[] {
  return placeAgencies(c.data, c.file).filter((a) => layersWithData(a) >= MIN_LAYERS);
}

function crumbs(c: Context, unitMany: string, name: string): string {
  return `<nav class="pe-crumbs" aria-label="Breadcrumb"><ol><li><a href="/${esc(c.file.place.slug)}/agencies/">Payees</a></li><li><span>${esc(capitalWord(unitMany))}</span></li><li><span aria-current="page">${esc(name)}</span></li></ol></nav>`;
}

/** Who the place's government is, in a sentence: "Minnesota's state government", "the city government". */
const govWho = (c: Context) =>
  c.file.place.kind === "city" ? `the ${c.govNoun}` : `${c.name}'s state government`;

// ---------- Blocks ----------

/** A small table: no figure buttons, so a page of many years and payees stays light. */
function table(label: string, heads: readonly string[], rows: readonly string[]): string {
  return `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(label)}"><table class="st-table"><caption class="sr">${esc(label)}</caption><thead><tr>${heads.map((h, i) => `<th scope="col"${i === 0 ? "" : ' class="st-num"'}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

function paidCard(c: Context, a: AgencyFacts): string {
  const cb = a.checkbook!;
  const words = agencyWords(cb.file, c.file.place.kind === "city");
  const years = [...cb.years].reverse();
  const rows = years.map((y, i) => {
    const before = years[i + 1];
    const change =
      before === undefined || !y.complete || !before.complete || before.amount <= 0
        ? "–"
        : wholeChange(y.amount / before.amount - 1);
    return `<tr><th scope="row">${esc(y.complete ? `Fiscal ${y.fiscalYear}` : `Fiscal ${y.fiscalYear} so far`)}</th><td class="st-num">${esc(money(y.amount))}</td><td class="st-num">${esc(change)}</td></tr>`;
  });
  const names = a.entry.checkbook?.names ?? [];
  const precision =
    cb.lead.year.precision === 1
      ? ""
      : ` Rounded by the source to the nearest ${esc(money(cb.lead.year.precision))}.`;
  return card({
    id: "ag-paid",
    title: "Paid, by year",
    cap: `What the checkbook records as paid by the ${esc(words.one)} ${esc(quoted(names))}, each ${c.file.place.kind === "city" ? "" : "state "}fiscal year. Change is before inflation, between complete years.${precision}`,
    body: table(`${a.entry.name}: paid by year`, ["Year", "Paid", "Change"], rows),
    foot: chips(
      checkbookChip(
        c.data,
        cb.lead.year.receipts.byAgency,
        `Payments by ${words.one}, ${cb.lead.label}`,
        words.many,
      ),
    ),
  });
}

function payeesCard(c: Context, a: AgencyFacts): string {
  const cb = a.checkbook!;
  const words = agencyWords(cb.file, c.file.place.kind === "city");
  const p = cb.payees;
  if (p === null)
    return note(
      `<p>The checkbook doesn't say which ${esc(words.one)} paid each payee in a form this site reads, so there's no list of whom this one paid.</p>`,
      "Whom it paid",
    );
  const links = payeeLinks(c);
  const rows = p.top.map(
    (t) =>
      `<tr><th scope="row">${links === null ? esc(t.name) : `<a href="${esc(links.payee(t.name))}">${esc(t.name)}</a>`}</th><td class="st-num">${esc(money(t.amount))}</td></tr>`,
  );
  const lines = [
    { label: INDIVIDUALS_LABEL, amount: p.individuals },
    { label: "Paid in bulk, not itemized", amount: p.notItemized },
    { label: "Names not confirmed as organizations, held back", amount: p.held },
    { label: "Every other payee", amount: p.other },
  ]
    .filter((l) => l.amount !== 0)
    .map(
      (l) =>
        `<tr><th scope="row">${esc(l.label)}</th><td class="st-num">${esc(money(l.amount))}</td></tr>`,
    );
  const filter = p.ledgerIds.length === 1 ? agencyFilterHref(c, p.ledgerIds[0]!) : null;
  return card({
    id: "ag-payees",
    title: "Whom it paid",
    cap: `${p.listed === 0 ? `No organization it paid in ${esc(fy(p.fiscalYear))} is listed by name` : `The largest of the ${esc(count(p.listed))} organizations it paid in ${esc(fy(p.fiscalYear))}`}, from the checkbook's payee records: ${esc(money(p.total))} in all. People are never named.`,
    body: `${table(`Whom ${a.entry.name} paid, ${fy(p.fiscalYear)}`, ["Payee", "Paid"], [...rows, ...lines])}${filter === null ? "" : `<p class="cap"><a href="${esc(filter)}">Every payee it paid</a>, in the table of every payee.</p>`}`,
    foot: chips(
      checkbookChip(
        c.data,
        cb.file.years.find((y) => y.fiscalYear === p.fiscalYear)?.receipts.payees,
        `Payees, ${fy(p.fiscalYear)}`,
        "payees",
      ),
    ),
  });
}

const SCOPE = {
  all_funds: "all funds",
  general_fund: "general fund",
  non_general_fund: "other funds",
} as const;

function budgetCard(c: Context, a: AgencyFacts): string {
  const b = a.budget!;
  const { proposed: pl, adopted: al } = b.stageLabels;
  const cell = (x: { amount: number; line: BudgetLine } | null, stage: string) =>
    x === null
      ? `<span class="muted">Not printed</span>`
      : figure({
          display: show(v(x.amount)),
          label: `${a.entry.name}, ${stage}, ${b.when}`,
          size: "small",
          receipt: budgetRows(c.data, b.cycle, x.line.receipt),
        });
  const rows = b.rows
    .map(
      (r) =>
        `<tr><th scope="row">${esc(r.name)}<span class="st-sub">${esc(capitalWord(SCOPE[r.scope]))}${r.original.toLowerCase() === r.name.toLowerCase() ? "" : ` · printed as “${esc(r.original)}”`}</span></th>${pl === null ? "" : `<td class="st-num">${cell(r.proposed, "proposed")}</td>`}${al === null ? "" : `<td class="st-num">${cell(r.adopted, "adopted")}</td>`}${pl !== null && al !== null ? `<td class="st-num">${r.change === null ? `<span class="muted">—</span>` : r.change === 0 ? "No change" : esc(`${r.change > 0 ? "+" : "−"}${money(Math.abs(r.change))}`)}</td>` : ""}</tr>`,
    )
    .join("");
  const heads = [
    pl === null ? null : esc(pl),
    al === null ? null : esc(al),
    pl !== null && al !== null ? "Adopted minus proposed" : null,
  ].filter((h) => h !== null);
  const notYet = al === null ? " The adopted budget isn't recorded yet." : "";
  return card({
    id: "ag-budget",
    title: "Budget",
    cap: `Its line${b.rows.length === 1 ? "" : "s"} in ${esc(c.file.place.kind === "city" ? `the ${c.govNoun}` : c.name)}'s budget for ${esc(b.when)}, as each version of the budget prints ${b.rows.length === 1 ? "it" : "them"}: ${esc(b.cycle.cycleLabel)}.${notYet} A difference is shown only between tables on the same basis.`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(`${a.entry.name}: budget`)}"><table class="st-table"><caption class="sr">${esc(`${a.entry.name} in the budget, ${b.when}`)}</caption><thead><tr><th scope="col">Line</th>${heads.map((h) => `<th scope="col" class="st-num">${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div><p class="cap"><a href="/${esc(c.file.place.slug)}/budget/">The whole budget</a>, on the Budget tab.</p>`,
  });
}

/** Its budget against spending, year by year, from the place's own dataset (budget-execution.ts). */
function executionCard(c: Context, a: AgencyFacts): string {
  const e = a.execution!;
  // One scope, so a half-width card stays one row a year: all funds where the source has them
  // for this agency (the agency as a whole), else the General Fund. The Budget tab has both.
  const scope = e.rows.some((r) => r.table.scope === "all_funds") ? "all_funds" : "general_fund";
  const mine = e.rows.filter((r) => r.table.scope === scope);
  const enc = mine.some((r) => r.table.columns.encumbered !== null);
  const all = [
    ...mine.map((r) => ({ t: r.table, l: r.line as ExecutionLine | null })),
    ...e.absent.filter((t) => t.scope === scope).map((t) => ({ t, l: null })),
  ].sort((x, y) => y.t.fiscalYear - x.t.fiscalYear);
  const amount = (n: number | null) =>
    n === null ? `<span class="muted">Not stated</span>` : esc(money(n));
  const rows = all
    .map(({ t, l }) => {
      const head = `<th scope="row">Fiscal ${t.fiscalYear}${t.status === "in_progress" ? `<span class="st-sub">In progress, as of ${esc(date(t.asOf, "short"))}</span>` : ""}</th>`;
      if (l === null)
        return `<tr>${head}<td class="st-note" colspan="${enc ? 4 : 3}"><span class="muted">No line in this year's data matches this ${esc(a.crosswalk.unit.one)} exactly; left out, not zero.</span></td></tr>`;
      return `<tr>${head}<td class="st-num">${amount(l.budget)}</td><td class="st-num">${amount(l.spent)}</td>${enc ? `<td class="st-num">${t.columns.encumbered === null ? `<span class="muted">—</span>` : amount(l.encumbered)}</td>` : ""}<td class="st-num">${l.share === null ? `<span class="muted">Not computed</span>` : esc(percent(l.share))}</td></tr>`;
    })
    .join("");
  const lead = [...mine].sort((x, y) => y.table.fiscalYear - x.table.fiscalYear)[0]!;
  const funds = scope === "all_funds" ? "all funds" : "the General Fund";
  return card({
    id: "ag-spending",
    title: "Budget and spending so far",
    cap: `${esc(capitalWord(funds))}, from ${esc(e.file.publisher)}'s ${esc(e.file.dataset.title)}, where its line is “${esc(lead.line.original)}”: ${esc(BUDGET_KIND_WORDS[lead.table.budgetKind])} (“${esc(lead.table.columns.budget.label)}”) beside what was spent (“${esc(lead.table.columns.spent?.label ?? "")}”). A year in progress counts spending so far.`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(`${a.entry.name}: budget and spending`)}"><table class="st-table"><caption class="sr">${esc(`${a.entry.name}: budget and spending by year, ${funds}`)}</caption><thead><tr><th scope="col">Year</th><th scope="col" class="st-num">Budget</th><th scope="col" class="st-num">Spent</th>${enc ? `<th scope="col" class="st-num">Encumbered</th>` : ""}<th scope="col" class="st-num">% spent</th></tr></thead><tbody>${rows}</tbody></table></div><p class="cap"><a href="/${esc(c.file.place.slug)}/budget/#spending-so-far">Every ${esc(a.crosswalk.unit.one)}'s spending so far</a>${scope === "all_funds" && e.rows.some((r) => r.table.scope === "general_fund") ? ", and the General Fund's," : ""} with the definitions and sources, on the Budget tab.</p>`,
    foot: chips(
      sourceChip(
        c.data,
        e.file.documents.find((d) => d.id === lead.line.doc)?.sourceId ?? "",
        `${lead.table.title}, fiscal ${lead.table.fiscalYear}`,
        [],
        undefined,
        `fiscal ${lead.table.fiscalYear}`,
      ),
    ),
  });
}

function staffCard(c: Context, a: AgencyFacts): string {
  const p = a.payroll!;
  const scope = payrollScope(c.file);
  const at = { file: c.file, scope };
  const title = p.file.fields.wages || p.file.fields.payRates ? "Staff and pay" : "Staff";
  const first = p.agencies[0]!;
  if (p.agencies.length === 1) {
    const g = agencyGlance(p.file, first);
    const stats = nstats(
      g.stats.map((s) => ({
        label: s.label,
        value: figure({
          display: s.display,
          label: s.exactLabel,
          size: "large",
          receipt: s.receipt,
        }),
      })),
    );
    return card({
      id: "ag-staff",
      title,
      cap: `${esc(g.line)} Recorded there as “${esc(first.name)}”.`,
      body: `${stats}<p class="cap"><a href="${esc(agencyHref(at, first))}">${esc(first.name)} on the Workforce tab</a>: its ${p.file.fields.jobs === false ? "count by year" : "job titles, divisions and years"}.</p>`,
      foot: payrollChips({ ...c, scope }, p.file),
    });
  }
  // A publisher's several groupings of one department's staff: each as its own row, nothing
  // averaged across them.
  const g = agencyGlance(p.file, first);
  const head = g.stats[0]?.label ?? "People";
  const wages = p.file.fields.wages;
  const rows = p.agencies.map(
    (x) =>
      `<tr><th scope="row"><a href="${esc(agencyHref(at, x))}">${esc(x.name)}</a></th><td class="st-num">${esc(count(x.n))}</td>${wages ? `<td class="st-num">${esc(money(x.wages))}</td>` : ""}</tr>`,
  );
  return card({
    id: "ag-staff",
    title,
    cap: `The payroll file published by ${esc(p.file.publisher)} lists this ${esc(a.crosswalk.unit.one)}'s staff under ${esc(count(p.agencies.length))} groupings, each with its own page on the Workforce tab.`,
    body: table(
      `${a.entry.name}: staff by payroll grouping`,
      ["Payroll grouping", head, ...(wages ? ["Wages"] : [])],
      rows,
    ),
    foot: payrollChips({ ...c, scope }, p.file),
  });
}

function findingsCard(c: Context, a: AgencyFacts): string {
  const href = `/${findingsPath(c.file.place.slug)}/`;
  const items = a.findings
    .slice(0, FINDINGS_SHOWN)
    .map(({ audit, finding, phrase }) => {
      const types = [
        finding.types.materialWeakness ? "material weakness" : null,
        finding.types.significantDeficiency ? "significant deficiency" : null,
        finding.types.questionedCosts ? "questioned costs" : null,
        finding.types.repeatFinding ? "repeat finding" : null,
      ].filter((t) => t !== null);
      const text = finding.summary ?? finding.excerpt.replace(/^Condition:\s*/, "");
      return `<li><p><strong>${esc(finding.referenceNumber)}</strong> · ${esc(finding.program)}${types.length === 0 ? "" : ` · ${esc(and(types))}`}</p><p class="cap">${esc(text)}</p><p class="cap">Names it as “${esc(phrase)}”, in the audit of ${esc(fy(audit.auditYear))}. <a href="${esc(audit.reportUrl)}">The audit at the Federal Audit Clearinghouse</a>.</p></li>`;
    })
    .join("");
  return card({
    id: "ag-findings",
    title: "Audit findings",
    cap: `Findings in ${esc(c.file.place.kind === "city" ? "the city's" : `${c.name}'s`)} federal single audits whose auditor's text names this ${esc(a.crosswalk.unit.one)}, from the Federal Audit Clearinghouse. A finding can name more than one.`,
    body: `<ul>${items}</ul><p class="cap">${a.findings.length > FINDINGS_SHOWN ? `${esc(count(a.findings.length - FINDINGS_SHOWN))} more name it. ` : ""}<a href="${esc(href)}">Every finding</a>, on the Audits tab.</p>`,
    foot: chips(
      ...(c.data.findings.byPlace.get(c.file.place.id)?.sourceIds.slice(0, 1) ?? []).map((id) =>
        sourceChip(c.data, id, "Single audit findings"),
      ),
    ),
  });
}

/** One line for each layer the agency isn't in, and why. */
function missingLines(c: Context, a: AgencyFacts): string[] {
  const x = extras(c.data, c.file);
  const unit = a.crosswalk.unit.one;
  const lines: string[] = [];
  if (a.checkbook === null)
    lines.push(
      x.checkbook === null
        ? `<strong>Payments:</strong> there's no checkbook for ${esc(c.inName)} on this site. <a href="/${esc(c.file.place.slug)}/agencies/">Why</a>.`
        : a.crosswalk.layers.checkbook === null
          ? `<strong>Payments:</strong> ${esc(a.crosswalk.notes[0] ?? "the checkbook isn't joined to this list.")} <a href="/${esc(c.file.place.slug)}/agencies/">The checkbook</a>.`
          : `<strong>Payments:</strong> the checkbook has no row this site matches to this ${esc(unit)}.`,
    );
  if (a.budget === null)
    lines.push(
      x.budgets.length === 0
        ? `<strong>Budget:</strong> there's no budget for ${esc(c.inName)} on this site. <a href="/${esc(c.file.place.slug)}/budget/">Why</a>.`
        : `<strong>Budget:</strong> the latest budget on this site (${esc(x.budgets.at(-1)!.cycleLabel)}) has no line this site matches to this ${esc(unit)}.`,
    );
  // Said only where the place publishes budget against actual; elsewhere the Budget tab says so.
  if (a.execution === null && x.execution !== null && a.budget !== null)
    lines.push(
      `<strong>Budget and spending so far:</strong> no line in ${esc(x.execution.dataset.title)} matches this ${esc(unit)}'s budget name exactly, so its spending isn't shown. <a href="/${esc(c.file.place.slug)}/budget/#spending-so-far">Every line</a>.`,
    );
  if (a.payroll === null)
    lines.push(
      x.payrollFor(payrollScope(c.file)) === null
        ? `<strong>Staff:</strong> there's no payroll file for ${esc(c.inName)} on this site.`
        : `<strong>Staff:</strong> the payroll file has no ${esc(unit)} this site matches to this one.`,
    );
  if (a.findings.length === 0) {
    const f = c.data.findings.byPlace.get(c.file.place.id);
    const n = f?.audits.reduce((s, au) => s + au.findings.length, 0) ?? 0;
    lines.push(
      n === 0
        ? `<strong>Audit findings:</strong> none on this site for ${esc(c.inName)}.`
        : `<strong>Audit findings:</strong> none of the ${esc(count(n))} findings in its latest single audits names this ${esc(unit)} in the text this site holds.`,
    );
  }
  return lines;
}

// ---------- The page ----------

function tiles(c: Context, a: AgencyFacts): string {
  const t: Kpi[] = [];
  const cb = a.checkbook;
  if (cb !== null)
    t.push({
      display: show(v(cb.lead.amount)),
      label: `Paid in ${fy(cb.lead.fiscalYear)}`,
      exactLabel: `${a.entry.name}, ${cb.lead.label}`,
      // Receipts are on the cards below, once each: the tiles repeat their figures.
      accent: true,
      sub: "Checkbook",
    });
  const b = a.budget;
  const lead = b?.rows.find((r) => r.scope === "all_funds") ?? b?.rows[0];
  if (b !== null && lead !== undefined) {
    const at = lead.adopted ?? lead.proposed!;
    const stage = lead.adopted === null ? "Proposed" : "Adopted";
    t.push({
      display: show(v(at.amount)),
      label: `${stage}, ${SCOPE[lead.scope]}, ${b.when}`,
      exactLabel: `${a.entry.name}, ${stage.toLowerCase()} budget, ${SCOPE[lead.scope]}, ${b.when}`,
      sub: b.rows.length > 1 ? `Budget · ${esc(lead.name)}` : "Budget",
    });
  }
  const p = a.payroll;
  if (p !== null) {
    const g = agencyGlance(p.file, p.agencies[0]!);
    const first = g.stats[0];
    const n = p.agencies.reduce((s, x) => s + x.n, 0);
    if (first !== undefined)
      t.push(
        p.agencies.length === 1
          ? {
              display: first.display,
              label: first.label,
              exactLabel: first.exactLabel,
              sub: "Payroll",
            }
          : {
              display: show(v(n), "count"),
              label: first.label,
              exactLabel: `${first.label}, ${a.entry.name}, ${p.agencies.length} payroll groupings together`,
              sub: `Payroll · ${count(p.agencies.length)} groupings`,
            },
      );
  }
  if (a.findings.length > 0)
    t.push({
      display: show(v(a.findings.length), "count"),
      label: a.findings.length === 1 ? "Audit finding names it" : "Audit findings name it",
      exactLabel: `Single-audit findings naming ${a.entry.name}`,
      sub: "Federal single audits",
    });
  return kpis(a.entry.name, t);
}

function agencyPage(c: Context, x: AgencyCrosswalk, a: AgencyFacts): AgencyPage {
  const unit = x.unit;
  const missing = missingLines(c, a);
  const top = [
    a.checkbook === null ? "" : paidCard(c, a),
    a.checkbook === null ? "" : payeesCard(c, a),
  ].filter((s) => s !== "");
  const mid = [
    a.budget === null ? "" : budgetCard(c, a),
    a.execution === null ? "" : executionCard(c, a),
    a.payroll === null ? "" : staffCard(c, a),
  ].filter((s) => s !== "");
  const blocks = [...top, ...mid];
  // Two to a row on a wide screen, in the order payments, payees, budget, staff.
  const rows: string[] = [];
  for (let i = 0; i < blocks.length; i += 2)
    rows.push(blocks[i + 1] === undefined ? blocks[i]! : grid(2, blocks[i]!, blocks[i + 1]!));
  const body = `<div class="pe">${crumbs(c, unit.many, a.entry.name)}${pageHead({
    title: a.entry.name.replace(/\s+/g, " "),
    sub: `${esc(capitalWord(`${/^[aeiou]/i.test(unit.one) ? "an" : "a"} ${unit.one}`))} of ${esc(govWho(c))}: ${esc(
      and(
        [
          a.checkbook === null ? null : "what the checkbook paid it and whom it paid",
          a.budget === null ? null : "its budget",
          a.execution === null ? null : "how much of it was spent",
          a.payroll === null ? null : "its staff",
          a.findings.length === 0 ? null : "the audit findings that name it",
        ].filter((x) => x !== null),
      ),
    )}, each with its own year and source.`,
  })}${stack(
    tiles(c, a),
    ...rows,
    a.findings.length === 0 ? "" : findingsCard(c, a),
    agencyContractsCard(c, a.contracts),
    agencyCapitalCard(c, a.entry, x.agencies),
    agencyDepthCard(c.data, c.file, a.depth, unit.one),
    missing.length === 0
      ? ""
      : note(`<ul>${missing.map((m) => `<li>${m}</li>`).join("")}</ul>`, "Not in every record"),
    note(
      `<p>The names are matched by the site's ${esc(unit.one)} crosswalk: exactly, once case, punctuation and words like “Department” are set aside, or by a hand-checked list. <a href="${REPO_URL}/blob/main/docs/agencies-method.md">How the matching works</a>.</p>`,
      "How these records are joined",
    ),
  )}</div>`;
  return {
    path: agencyPageHref(c, a.entry.slug).slice(1, -1),
    title: `${a.entry.name} · ${capitalWord(unit.many)}`,
    description: `${a.entry.name}, ${c.file.place.kind === "city" ? `the ${c.name} ${c.govNoun}` : `${c.name}'s state government`}: payments, payees, budget, staff and audit findings, each with its source.`,
    body,
  };
}

/** Every agency page of a place. */
export function agencyPages(c: Context): AgencyPage[] {
  const x = agencyCrosswalk(c.data, c.file.place.id);
  if (x === null) return [];
  return pagedAgencies(c).map((a) => agencyPage(c, x, a));
}
