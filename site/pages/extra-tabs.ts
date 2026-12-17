// The tabs built from a place's datasets beyond Census finances (docs/redesign-2026-12.md §4.2,
// step 10), each modeled on the Minnesota and Minneapolis sites: Agencies & payees (the state's
// or city's checkbook), Budget (proposed and adopted, with the timeline), Workforce (Census ASPEP)
// and the pensions half of Pensions & debt (Census ASPP). Every tab renders from whatever the
// place's file holds and says what it doesn't; no place is named here.
//
// The rules the national site keeps: every number has its receipt; missing is never zero; each
// dataset keeps its own year label; nothing here is added to or divided by Census's figures; no
// individual is ever named (checkbook payees are organizations, people are one total).
import {
  BUDGET_STAGES,
  isBienniumOnly,
  type BudgetBiennium,
  type BudgetBienniumSnapshot,
  type BudgetCycleFile,
  type BudgetReceipt,
  type BudgetSnapshot,
  type BudgetTable,
} from "../../schema/budgets.ts";
import {
  CHECKBOOK_CATEGORY_LABELS,
  INDIVIDUALS_LABEL,
  REDACTION_REASONS,
  type CheckbookFile,
  type CheckbookReceipt,
  type CheckbookYear,
} from "../../schema/checkbook.ts";
import type { PensionAmount, PensionCount, PensionLevel } from "../../schema/pensions.ts";
import type { Amount, Scope } from "../../schema/types.ts";
import {
  WORKFORCE_FUNCTIONS,
  WORKFORCE_FUNCTION_INFO,
  type WorkforceRecord,
} from "../../schema/workforce.ts";
import {
  barRows,
  card,
  foldedNote,
  gapList,
  grid,
  histogram,
  kpis,
  linkCard,
  mixBar,
  note,
  nstats,
  pageHead,
  sparkline,
  stack,
  type BarRow,
  type GapItem,
  type Kpi,
} from "../ui/components/kit.ts";
import { sortTable } from "../ui/components/sort-table.ts";
import { trendChart } from "../ui/components/trend-chart.ts";
import { figure } from "../ui/figure.ts";
import { count, date, money, percent, show, wholeChange, type Display } from "../ui/format.ts";
import { cleanText, esc, escText } from "../ui/html.ts";
import { MONTHS } from "../ui/format.ts";
import { noteHtml } from "../ui/words.ts";
import type { SiteData } from "./data.ts";
import { extras, payrollScope, type PensionFile } from "./extras-data.ts";
import { payrollGapNote, payrollTab } from "./payroll.ts";
import { capitalFirst, possessiveName } from "./names.ts";
import { payeeLinks } from "./payees.ts";
import { grantsHref, grantsFile } from "./grants.ts";
import { contractsLine } from "./contracts.ts";
import { agencyWords, capitalWord } from "./agency-words.ts";
import { agencyPageFor } from "./agencies-paths.ts";
import { deflator } from "./inflation.ts";
import { spendingLabel } from "./labels.ts";
import type { Context } from "./place.ts";
import { chips, sourceChip, sourceRows } from "./receipts.ts";
import { scopeBase } from "./tabs.ts";
import { shortenedNames, shownName } from "./shortened.ts";
import { executionSection } from "./budget-execution.ts";
import { capitalLine } from "./capital.ts";

// ---------- Shared ----------

const v = (amount: number): Amount => ({ kind: "value", amount });

const fromPension = (a: PensionAmount): Amount =>
  a.kind === "value" ? v(a.amount) : { kind: a.kind };
const fromCount = (a: PensionCount): Amount => (a.kind === "value" ? v(a.count) : { kind: a.kind });

function tappable(display: Display, label: string, receipt: string | undefined): string {
  return figure({ display, label, size: "small", receipt, whyHref: "/methods/#missing" });
}

/** A fiscal year that starts in `start`: the shape inflation.ts reads. */
const fyShape = (start: number) => ({ startMonth: start, endMonth: ((start + 10) % 12) + 1 });

// ---------- Agencies & payees (checkbooks) ----------

function checkbookRows(data: SiteData, r: CheckbookReceipt | undefined): string | undefined {
  if (r === undefined) return undefined;
  return sourceRows(
    data,
    r.sourceId,
    [],
    `How to reproduce it: ${r.query}${r.note === undefined ? "" : ` ${r.note}`}`,
  );
}

export function checkbookChip(
  data: SiteData,
  r: CheckbookReceipt | undefined,
  label: string,
  what: string,
): string {
  if (r === undefined) return "";
  return sourceChip(
    data,
    r.sourceId,
    label,
    [],
    `How to reproduce it: ${r.query}${r.note === undefined ? "" : ` ${r.note}`}`,
    what,
  );
}

/** "fiscal 2026" from a checkbook's own year label ("State fiscal year 2026 (July 2025 to June 2026)"). */
const shortYear = (y: CheckbookYear): string => `fiscal ${y.fiscalYear}`;

/** The licence line a publisher attached (data/checkbooks/LICENSES.md) and every source's terms. */
function checkbookTerms(data: SiteData, file: CheckbookFile): string {
  const lic = data.extras?.licenses.get(file.placeId);
  const ids = new Set(
    file.years.flatMap((y) =>
      Object.values(y.receipts)
        .filter((r): r is CheckbookReceipt => r !== undefined)
        .map((r) => r.sourceId),
    ),
  );
  const terms = [
    ...new Set(
      [...ids].map((id) => data.sources.get(id)?.terms).filter((t): t is string => t !== undefined),
    ),
  ];
  const licence =
    lic === undefined
      ? ""
      : `<p><strong>License:</strong> <a href="${escText(lic.url)}">${escText(lic.name)}</a>. ${escText(lic.attribution)}</p>`;
  return note(
    `${licence}<p>${terms.length === 0 ? "" : `Reuse terms of the sources: ${terms.map((t) => noteHtml(t)).join("; ")}.`}</p>`,
    lic === undefined ? "Reuse" : "License and attribution",
  );
}

export function agenciesTab(c: Context): string {
  const file = extras(c.data, c.file).checkbook;
  if (file === null) return "";
  const data = c.data;
  const latestComplete = file.years.find((y) => y.fiscalYear === file.coverage.latestCompleteYear);
  const y = latestComplete ?? file.years.at(-1);
  if (y === undefined) return "";
  const inProgress = file.years.filter((x) => !x.complete && x.fiscalYear > y.fiscalYear);
  const prev = [...file.years].reverse().find((x) => x.complete && x.fiscalYear < y.fiscalYear);
  const who = c.file.place.kind === "city" ? `the ${c.govNoun}` : `${c.name}'s state government`;
  const isCity = c.file.place.kind === "city";
  const words = agencyWords(file, isCity);
  // The shared labels speak of a state ("Transfers between state accounts"): a city's say city.
  const catLabel = (k: keyof typeof CHECKBOOK_CATEGORY_LABELS): string =>
    isCity
      ? CHECKBOOK_CATEGORY_LABELS[k].replace(/\bstate\b/g, "city")
      : CHECKBOOK_CATEGORY_LABELS[k];
  const label = shortYear(y);
  const exactPrecision =
    y.precision === 1
      ? ""
      : ` The source publishes these figures rounded to the nearest ${money(y.precision)}.`;
  const payees = "rows" in y.payees ? y.payees : null;
  // The payee ledger, where the run wrote one: every payee, and pages for the largest.
  const ledger = payeeLinks(c);
  const listedAll = ledger?.listed(y.fiscalYear) ?? null;
  const top10 = payees === null ? null : payees.rows.slice(0, 10).reduce((s, r) => s + r.amount, 0);

  const tiles = kpis(`Payments, ${label}`, [
    {
      display: show(v(y.total)),
      label: `Paid in ${label}`,
      exactLabel: `Payments, ${y.label}`,
      receipt: checkbookRows(data, y.receipts.total),
      accent: true,
    },
    {
      display: show(v(y.byAgency.length), "count"),
      label: `${capitalWord(words.many)} that paid`,
      exactLabel: `${capitalWord(words.many)}, ${y.label}`,
      receipt: checkbookRows(data, y.receipts.byAgency),
    },
    {
      display:
        payees === null
          ? { kind: "not_reported" }
          : show(v(listedAll ?? payees.rows.length), "count"),
      label: "Organizations listed by name",
      exactLabel: `Payees listed, ${y.label}`,
      receipt: checkbookRows(data, y.receipts.payees),
      sub: ledger === null ? undefined : `<a href="${escText(ledger.all)}">See every payee</a>`,
    },
    {
      display:
        top10 === null || y.total <= 0
          ? { kind: "not_reported" }
          : show(v(top10 / y.total), "percent"),
      label: "Paid to the 10 largest payees",
      exactLabel: `The 10 largest payees' share of payments, ${y.label}`,
      receipt: checkbookRows(data, y.receipts.payees),
    },
  ]);

  const scope = (file.coverage as { scope?: { includes?: string[]; excludes?: string[] } }).scope;
  const list = (items: readonly string[]) =>
    `<ul>${items.map((s) => `<li>${noteHtml(s)}</li>`).join("")}</ul>`;
  // The first "included" line often restates the source line word for word: shown once.
  const basis = file.basis.trim();
  const includes = (scope?.includes ?? []).filter(
    (s) => !basis.startsWith(s.trim().replace(/\.$/, "")),
  );
  const what = foldedNote({
    title: "What this measures",
    summary: `<p>Payments recorded in ${esc(who)}'s own accounting system in ${escText(label)}. A different measure from the Census figures on the other tabs, so they won't match: payroll is paid outside the checkbook, and some money is counted again as it moves between accounts.</p>`,
    more: "What's included",
    details: `${includes.length === 0 ? "" : `<p><strong>Included</strong></p>${list(includes)}`}${
      scope?.excludes === undefined || scope.excludes.length === 0
        ? ""
        : `<p><strong>Not included</strong></p>${list(scope.excludes)}`
    }<p><strong>Source:</strong> ${noteHtml(basis)}${escText(exactPrecision)}</p>`,
  });

  // What they bought.
  const bought = Array.isArray(y.byCategory)
    ? (() => {
        const cats = [...y.byCategory]
          .filter((x) => x.amount !== 0)
          .sort((a, b) => b.amount - a.amount);
        const max = Math.max(0, ...cats.map((x) => x.amount));
        const rows: BarRow[] = cats.map((x) => {
          // The government's own names, unless one only restates ours ("Debt payments & loans"
          // under "Debt payments and loans"), as the Workforce rows do. Two short ones at most:
          // a system's long codes ("Contract type PRO SERV-AVIATION") become a count.
          const own = x.stateCategories
            .map((s) => cleanText(s.name.trim()))
            .filter((n) => !restates(n, catLabel(x.category)));
          const short = own.filter((n) => n.length <= 32).slice(0, 2);
          const named = short.length === 0 ? own.slice(0, 1) : short;
          const others = own.length - named.length;
          const codes =
            named.length === 0
              ? ""
              : ` · ${named.join(", ")}${others > 0 ? ` and ${count(others)} more` : ""}`;
          return {
            name: escText(catLabel(x.category)),
            small: `${esc(percent(x.amount / y.total))} of payments${escText(codes)}`,
            display: show(v(x.amount)),
            exactLabel: `${catLabel(x.category)}, ${y.label}`,
            receipt: checkbookRows(data, y.receipts.byCategory),
            bar: max > 0 && x.amount > 0 ? x.amount / max : null,
            quiet: x.category === "transfers_within_government",
            // Grants open the Grants page: by year, with the largest recipients (pages/grants.ts).
            href:
              x.category === "grants_to_organizations" && grantsFile(data, c.file.place.id) !== null
                ? grantsHref(c)
                : undefined,
          };
        });
        const zero = y.byCategory.filter((x) => x.amount === 0).map((x) => catLabel(x.category));
        return card({
          id: "bought",
          title: "What they bought",
          cap: `Payments in ${escText(label)} by what was bought, sorted into shared categories from ${esc(who)}'s own codes. Transfers between ${isCity ? "city" : "state"} accounts are money moved, not a final purchase.`,
          body: `${barRows(rows)}${zero.length === 0 ? "" : `<p class="cap">None recorded: ${escText(zero.join(", "))}.</p>`}`,
          foot: chips(
            checkbookChip(
              data,
              y.receipts.byCategory,
              `Payments by category, ${y.label}`,
              "categories",
            ),
          ),
        });
      })()
    : card({
        id: "bought",
        title: "What they bought",
        body: `<p class="cap">${escText(y.byCategory.note)}</p>`,
      });

  // A name the source cut off at its field's width ends in "…", with a word on why (shortened.ts).
  const cut = shortenedNames(data, file);
  const nameCell = (name: string, originals: readonly string[], href?: string | null): string => {
    // Spellings that differ from the name only in case or spacing say nothing new.
    const key = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim();
    const seen = new Set([key(name)]);
    const other = originals.filter((n) => !seen.has(key(n)) && seen.add(key(n)) !== undefined);
    const recorded =
      other.length > 0
        ? `<span class="st-sub st-sub--rec">recorded as ${escText(
            other
              .slice(0, 3)
              .map((n) => shownName(n, cut))
              .join("; "),
          )}</span>`
        : "";
    const why = cut.has(name) ? `<span class="st-sub">Name shortened by the source</span>` : "";
    const shown = escText(shownName(name, cut));
    return `${href === undefined || href === null ? shown : `<a href="${escText(href)}">${shown}</a>`}${recorded}${why}`;
  };

  // Every agency, with change from the year before when both years are complete.
  const d = deflator(data, fyShape(file.fiscalYearStartMonth), y.fiscalYear);
  const recent = file.years.filter((x) => x.fiscalYear <= y.fiscalYear).slice(-8);
  const agencyRows = y.byAgency.map((a) => {
    const before = prev?.byAgency.find((b) => b.id === a.id);
    const change = before === undefined || before.amount <= 0 ? null : a.amount / before.amount - 1;
    const real =
      before === undefined || prev === undefined || d === null
        ? null
        : (() => {
            const adj = d.adjust(v(before.amount), prev.fiscalYear);
            return adj.kind === "value" && adj.amount > 0 ? a.amount / adj.amount - 1 : null;
          })();
    const pctWords = (n: number | null) =>
      n === null ? `<span class="muted">Not compared</span>` : esc(wholeChange(n));
    const trend = sparkline(
      recent.map((x) => x.byAgency.find((b) => b.id === a.id)?.amount ?? null),
    );
    return {
      name: a.name,
      cells: [
        nameCell(
          a.name,
          a.originalNames,
          agencyPageFor(c, "checkbook", a.id) ?? ledger?.agency(a.id),
        ),
        // The exact figure on tap; the source is the card's chip, once, not in every row's
        // popover (a long table carried the same receipt hundreds of times).
        tappable(show(v(a.amount)), `${shownName(a.name, cut)}, ${y.label}`, undefined),
        before === undefined ? `<span class="muted">—</span>` : esc(money(before.amount)),
        pctWords(change),
        pctWords(real),
        trend,
      ],
      values: { amount: a.amount, change: real },
    };
  });
  const agencies = card({
    id: "agencies",
    title: `Every ${words.one}`,
    cap: `${
      prev === undefined
        ? `${escText(y.label)}. No earlier complete year to compare with.`
        : `${escText(y.label)}, with ${escText(shortYear(prev))} beside it. Changes compare complete years only; after inflation uses consumer prices over each fiscal year.`
    }${words.why === null ? "" : ` ${escText(words.why)}`}`,
    body: sortTable({
      id: "agency-table",
      limit: { rows: 25, noun: words.many },
      lazyOrders: true,
      caption: `Payments by ${words.one}, ${y.label}`,
      columns: [
        { label: capitalWord(words.one) },
        { label: capitalize(label), numeric: true },
        { label: prev === undefined ? "Year before" : capitalize(shortYear(prev)), numeric: true },
        { label: "Change", numeric: true },
        { label: "After inflation", numeric: true },
        { label: "Trend" },
      ],
      rows: agencyRows,
      sorts: [
        { id: "amount", label: "Largest" },
        { id: "name", label: "Name" },
        { id: "change", label: "Change" },
      ],
    }),
    foot: chips(
      checkbookChip(data, y.receipts.byAgency, `Payments by ${words.one}, ${y.label}`, "agencies"),
    ),
  });

  // Payees: organizations by name, people only as one total.
  const payeesCard =
    payees === null
      ? card({
          id: "payees",
          title: "Who was paid",
          body: `<p class="cap">${escText("note" in y.payees ? y.payees.note : "")}</p>`,
        })
      : (() => {
          const prevPayees = prev !== undefined && "rows" in prev.payees ? prev.payees.rows : [];
          const rows = payees.rows.map((p) => {
            const before = prevPayees.find((b) => b.name === p.name);
            const change =
              before === undefined || before.amount <= 0 ? null : p.amount / before.amount - 1;
            const trend = sparkline(
              recent.map((x) =>
                "rows" in x.payees
                  ? (x.payees.rows.find((r) => r.name === p.name)?.amount ?? null)
                  : null,
              ),
            );
            return {
              name: p.name,
              cells: [
                nameCell(p.name, p.originalNames, ledger?.payee(p.name)),
                esc(p.kind === "government" ? "Government" : "Organization"),
                tappable(show(v(p.amount)), `${shownName(p.name, cut)}, ${y.label}`, undefined),
                change === null
                  ? `<span class="muted">Not compared</span>`
                  : esc(wholeChange(change)),
                trend,
              ],
              values: { amount: p.amount, change },
            };
          });
          const rest: BarRow[] = [
            {
              name: escText(INDIVIDUALS_LABEL),
              small:
                payees.individuals.payees === null
                  ? ""
                  : `${esc(count(payees.individuals.payees))} payees, counted together`,
              display: show(v(payees.individuals.amount)),
              exactLabel: `${INDIVIDUALS_LABEL}, ${y.label}`,
              receipt: checkbookRows(data, y.receipts.payees),
              bar: null,
            },
            // A checkbook that itemizes everything has no bulk row, rather than a "$0" one.
            ...(payees.notItemized.amount === 0 && payees.notItemized.labels.length === 0
              ? []
              : [
                  {
                    name: "Paid in bulk, not itemized",
                    small: escText(payees.notItemized.labels.slice(0, 4).join(", ")),
                    display: show(v(payees.notItemized.amount)),
                    exactLabel: `Payments not itemized by payee, ${y.label}`,
                    receipt: checkbookRows(data, y.receipts.payees),
                    bar: null,
                  },
                ]),
            {
              name: "Every other payee",
              small:
                "Organizations below the listed rows, and names not confirmed as organizations",
              display: show(v(payees.other)),
              exactLabel: `Other payees, ${y.label}`,
              receipt: checkbookRows(data, y.receipts.payees),
              bar: null,
            },
          ];
          return card({
            id: "payees",
            title: "Who was paid",
            cap: `The ${esc(count(payees.rows.length))} largest organizations paid in ${escText(label)}${
              ledger === null
                ? ""
                : `; <a href="${escText(ledger.all)}">see every payee${listedAll === null ? "" : ` (${esc(count(listedAll))} this year)`}</a>, with search, years and ${escText(words.many)}`
            }. People are never named: every payment to a person, and every payee the ${isCity ? "city" : "state"} withheld, is one total.`,
            body: `${sortTable({
              id: "payee-table",
              limit: { rows: 25, noun: "payees" },
              lazyOrders: true,
              caption: `Largest payees, ${y.label}`,
              columns: [
                { label: "Payee" },
                { label: "Kind" },
                { label: capitalize(label), numeric: true },
                {
                  label: prev === undefined ? "Change" : `Since ${shortYear(prev)}`,
                  numeric: true,
                },
                { label: "Trend" },
              ],
              rows,
              sorts: [
                { id: "amount", label: "Largest" },
                { id: "name", label: "Name" },
              ],
            })}${barRows(rest, "rows--totals")}`,
            foot: chips(checkbookChip(data, y.receipts.payees, `Payees, ${y.label}`, "payees")),
          });
        })();

  // Months.
  const months =
    y.monthly.kind === "value" && y.monthly.months.length > 0
      ? card({
          id: "months",
          title: "By month",
          body: histogram(
            "checkbook-months",
            `Paid each month, ${y.label}`,
            y.monthly.months.map((m) => ({
              label: `${MONTHS[Number(m.month.slice(5)) - 1]?.slice(0, 3) ?? m.month} ${m.month.slice(2, 4)}`,
              amount: m.amount,
              text: money(m.amount),
            })),
            `The months add up to ${esc(money(y.total))}, the year's total.`,
          ),
          foot: chips(
            checkbookChip(data, y.receipts.monthly, `Payments by month, ${y.label}`, "months"),
          ),
        })
      : "";

  // What was withheld, and why.
  const log = file.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear);
  const REASON: Record<(typeof REDACTION_REASONS)[number], string> = {
    state_flag_individual: `The ${isCity ? "city" : "state"}'s own data marks the payee as a person`,
    state_redacted: `The ${isCity ? "city" : "state"} withheld the name`,
    person_like_name: "The name reads as a person's",
    unverified_name_held: "Ranked among the largest but not confirmed to be an organization",
  };
  const withheld =
    log === undefined || log.byReason.length === 0
      ? ""
      : note(
          `<ul>${log.byReason.map((r) => `<li>${escText(REASON[r.reason])}: ${esc(count(r.payees))} payees, ${esc(money(r.amount))}.</li>`).join("")}</ul><p>A fingerprint of the withheld names (sha256 <span class="mono">${escText(log.namesDigest.slice(0, 12))}</span>) lets anyone with the raw files confirm the same set was withheld, without the names being published.</p>`,
          `Names not shown in ${label}`,
        );

  const later =
    inProgress.length === 0
      ? ""
      : note(
          `<p>${inProgress.map((x) => `${escText(x.label)} so far: ${esc(money(x.total))}.`).join(" ")} A year in progress is never compared with a complete one.</p>`,
          "This year so far",
        );
  // Years with the same reason are said once: "Fiscal 2015 to fiscal 2021: ...".
  const missingGroups: { from: number; to: number; reason: string }[] = [];
  for (const m of [...file.coverage.missingYears].sort((a, b) => a.fiscalYear - b.fiscalYear)) {
    const last = missingGroups.at(-1);
    if (last !== undefined && last.reason === m.reason && last.to === m.fiscalYear - 1)
      last.to = m.fiscalYear;
    else missingGroups.push({ from: m.fiscalYear, to: m.fiscalYear, reason: m.reason });
  }
  const yearsWords = (g: { from: number; to: number }) =>
    g.from === g.to ? `Fiscal ${g.from}` : `Fiscal ${g.from} to fiscal ${g.to}`;
  const missing =
    missingGroups.length === 0
      ? ""
      : note(
          `<ul>${missingGroups.map((g) => `<li>${escText(yearsWords(g))}: ${noteHtml(g.reason)}</li>`).join("")}</ul>`,
          "Years not available",
        );

  const body = `${pageHead({
    above: `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span><span>Payments, ${escText(y.label.replace(/^State\b/, "state"))}</span></p>`,
    title: `${capitalWord(words.many)} and payees`,
    sub: `Who ${esc(who)} paid, which ${escText(words.many)} paid them and what for, from its checkbook.`,
  })}${contractsLine(c)}${stack(tiles, what, bought, agencies, payeesCard, months, withheld, later, missing, checkbookTerms(data, file))}`;
  return body;
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Words only, "&" as "and": "Roads, bridges & buildings" reads as "roads bridges and buildings". */
const plainName = (s: string): string =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A state's category name that says what our label says, or our label and an aside. */
const restates = (name: string, label: string): boolean => {
  const n = plainName(name);
  const l = plainName(label);
  return n === l || n.startsWith(`${l} `);
};

// ---------- Budget ----------

export function budgetRows(
  data: SiteData,
  file: BudgetCycleFile,
  r: BudgetReceipt,
): string | undefined {
  const doc = file.documents.find((d) => d.id === r.doc);
  if (doc === undefined) return undefined;
  const where = [
    r.pageLabel,
    r.page === null ? "" : `PDF page ${r.page}`,
    `table “${r.table}”`,
    r.row === null ? "" : `row “${r.row}”`,
    r.column === null ? "" : `column “${r.column}”`,
  ]
    .filter((x) => x !== "")
    .join(", ");
  const derived = r.derived === undefined ? "" : ` Computed: ${r.derived.method}`;
  return sourceRows(data, doc.sourceId, [], `${doc.title}: ${where}.${derived}`);
}

const MEASURE_WORDS = { spending: "Spending", revenue: "Revenue", positions: "Positions" } as const;
const SCOPE_WORDS = {
  all_funds: "all funds",
  general_fund: "general fund",
  non_general_fund: "other funds",
} as const;

/** A year's snapshot or a biennium's: what the totals and tables are read from. */
type AnySnapshot = Pick<BudgetSnapshot, "totals" | "tables">;

function totalOf(s: AnySnapshot, measure: string, scope: string) {
  return s.totals.find((t) => t.measure === measure && t.scope === scope);
}

function tableOf(s: AnySnapshot, measure: string, dimension: string): BudgetTable | undefined {
  return (
    s.tables.find(
      (t) => t.measure === measure && t.scope === "all_funds" && t.dimension === dimension,
    ) ?? s.tables.find((t) => t.measure === measure && t.dimension === dimension)
  );
}

const amountDisplay = (measure: string, amount: number): Display =>
  measure === "positions"
    ? {
        kind: "value",
        text: `${count(Math.round(amount))} FTE`,
        exact: `${amount.toLocaleString("en-US")} FTE`,
        spoken: `${count(Math.round(amount))} full-time equivalent positions`,
      }
    : show(v(amount));

/** The latest cycle's budget year: the first fiscal year the latest book proposes or adopts. */
function budgetYear(cycle: BudgetCycleFile): number {
  const main = cycle.snapshots.filter(
    (s) => s.role !== "planned_out_year" && s.role !== "prior_year_restated",
  );
  return Math.min(...(main.length > 0 ? main : cycle.snapshots).map((s) => s.fiscalYear));
}

/** The timeline, with each step's quote on its receipt. */
function budgetTimeline(data: SiteData, cycle: BudgetCycleFile): string {
  return cycle.events.length === 0
    ? ""
    : card({
        id: "timeline",
        title: "Timeline",
        cap: "Each step as the government's own documents date it. Held means the source says it happened; scheduled means it was announced ahead.",
        body: `<ol class="tl">${[...cycle.events]
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((e) => {
            const when =
              e.date.length === 7
                ? `${MONTHS[Number(e.date.slice(5)) - 1]} ${e.date.slice(0, 4)}`
                : date(e.date);
            const rec = budgetRows(data, cycle, { ...e.receipt });
            return `<li class="tl-step tl-step--${e.status}"><span class="tl-date">${escText(when)}</span><span class="tl-label">${escText(e.label)}</span><span class="badge ${e.status === "held" ? "badge--included" : ""}">${e.status === "held" ? "Held" : "Scheduled"}</span>${rec === undefined ? "" : figure({ display: { kind: "value", text: "Source", exact: `“${e.receipt.quote}”`, spoken: "source" }, label: e.label, size: "small", receipt: rec })}</li>`;
          })
          .join("")}</ol>`,
      });
}

export function budgetTab(c: Context): string {
  const cycles = extras(c.data, c.file).budgets;
  const cycle = cycles.at(-1);
  if (cycle === undefined) return "";
  if (isBienniumOnly(cycle)) return bienniumBudgetTab(c, cycles, cycle);
  const data = c.data;
  const fy = budgetYear(cycle);
  const snaps = cycle.snapshots
    .filter((s) => s.fiscalYear === fy)
    .sort((a, b) => BUDGET_STAGES.indexOf(a.stage) - BUDGET_STAGES.indexOf(b.stage));
  const adopted = snaps.find((s) => s.stage === "adopted");
  const proposed = [...snaps].reverse().find((s) => s.stage === "proposed");
  const lead = adopted ?? proposed ?? snaps[0];
  if (lead === undefined) return "";
  const pair = (measure: string, scope: string, s: BudgetSnapshot | undefined) => {
    const t = s === undefined ? undefined : totalOf(s, measure, scope);
    return t;
  };
  const lower = (t: string) => t.replace(/^\w/, (m) => m.toLowerCase());
  const fyWords =
    cycle.cadence === "biennial"
      ? `fiscal ${fy}, the first year of the ${lower(cycle.cycleLabel)}`
      : lower(cycle.cycleLabel);
  const vote = cycle.events.find((e) => e.kind === "adopted" && e.status === "scheduled");
  const both = adopted !== undefined && proposed !== undefined;

  const tile = (
    label: string,
    s: BudgetSnapshot | undefined,
    measure = "spending",
    scope = "all_funds",
  ) => {
    const t = pair(measure, scope, s);
    return {
      display:
        t === undefined
          ? ({ kind: "not_reported" } as Display)
          : amountDisplay(measure, t.value.amount),
      label,
      pending: s === undefined && label.startsWith("Adopted") ? "Not yet" : undefined,
      exactLabel: `${label}, fiscal ${fy}`,
      receipt: t === undefined ? undefined : budgetRows(data, cycle, t.value.receipt),
      sub:
        s === undefined
          ? label.startsWith("Adopted")
            ? `Not adopted yet${vote === undefined ? "" : `: ${escText(vote.label.toLowerCase())} scheduled for ${esc(date(vote.date))}`}`
            : undefined
          : escText(s.stageLabel),
    };
  };
  const tiles = kpis(`Budget, fiscal ${fy}`, [
    { ...tile("Proposed, all funds", proposed), accent: adopted === undefined },
    { ...tile("Adopted, all funds", adopted), accent: adopted !== undefined },
    tile("General fund", lead, "spending", "general_fund"),
    tile("Positions", lead, "positions", "all_funds"),
  ]);

  const timeline = budgetTimeline(data, cycle);

  // Proposed versus adopted: every total the book prints, side by side, on the same basis only.
  const rowsPV = (["spending", "revenue", "positions"] as const).flatMap((m) =>
    (["all_funds", "general_fund", "non_general_fund"] as const).flatMap((sc) => {
      const cells = snaps.map((s) => totalOf(s, m, sc));
      if (cells.every((t) => t === undefined)) return [];
      const a = adopted === undefined ? undefined : totalOf(adopted, m, sc);
      const p = proposed === undefined ? undefined : totalOf(proposed, m, sc);
      const diff =
        a !== undefined && p !== undefined && a.basisKey === p.basisKey
          ? a.value.amount - p.value.amount
          : null;
      return [
        `<tr><th scope="row">${escText(MEASURE_WORDS[m])}, ${escText(SCOPE_WORDS[sc])}</th>${cells
          .map((t) =>
            t === undefined
              ? `<td class="st-num"><span class="muted">Not printed</span></td>`
              : `<td class="st-num">${tappable(amountDisplay(m, t.value.amount), `${MEASURE_WORDS[m]}, ${SCOPE_WORDS[sc]}, fiscal ${fy}`, budgetRows(data, cycle, t.value.receipt))}</td>`,
          )
          .join(
            "",
          )}${both ? `<td class="st-num">${diff === null ? `<span class="muted">—</span>` : escText(`${diff >= 0 ? "+" : "−"}${m === "positions" ? `${count(Math.abs(Math.round(diff)))} FTE` : money(Math.abs(diff))}`)}</td>` : ""}</tr>`,
      ];
    }),
  );
  const versus = card({
    id: "proposed-adopted",
    title: adopted === undefined ? "Proposed" : "Proposed versus adopted",
    cap: `Fiscal ${fy}, as each version of the budget prints it. A difference is shown only between figures on the same basis.${adopted === undefined ? " The adopted budget isn't recorded yet." : ""}`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="Proposed and adopted totals"><table class="st-table"><caption class="sr">Proposed and adopted totals, fiscal ${fy}</caption><thead><tr><th scope="col">Total</th>${snaps.map((s) => `<th scope="col" class="st-num">${escText(s.stageLabel)}</th>`).join("")}${both ? `<th scope="col" class="st-num">Adopted minus proposed</th>` : ""}</tr></thead><tbody>${rowsPV.join("")}</tbody></table></div>`,
  });

  // Departments and revenue, from the leading version, with the proposed figure beside.
  const breakdown = (
    measure: "spending" | "revenue",
    dimension: "department" | "source",
    id: string,
    title: string,
  ) => {
    const t = tableOf(lead, measure, dimension);
    if (t === undefined) return "";
    const other =
      lead === adopted && proposed !== undefined
        ? tableOf(proposed, measure, dimension)
        : undefined;
    const same = other !== undefined && other.basisKey === t.basisKey ? other : undefined;
    const lines = [...t.lines].sort((a, b) => b.amount - a.amount);
    const max = Math.max(0, ...lines.map((l) => l.amount));
    const rows: BarRow[] = lines.map((l) => {
      const p = same?.lines.find((x) => x.key === l.key);
      const d = p === undefined ? null : l.amount - p.amount;
      return {
        name: escText(l.name),
        small: `${esc(percent(t.total.amount > 0 ? l.amount / t.total.amount : 0))} of the total${d === null || d === 0 ? "" : ` · ${d > 0 ? "+" : "−"}${esc(money(Math.abs(d)))} from the proposal`}${l.original !== l.name && l.original.toLowerCase() !== l.name.toLowerCase() ? ` · printed as “${escText(l.original)}”` : ""}`,
        display: show(v(l.amount)),
        exactLabel: `${l.name}, ${lead.stageLabel}, fiscal ${fy}`,
        receipt: budgetRows(data, cycle, l.receipt),
        bar: max > 0 && l.amount > 0 ? l.amount / max : null,
        quiet: l.amount < 0,
        // A department's row opens its page, where the crosswalk joins one (pages/agencies.ts).
        href:
          dimension === "department" ? (agencyPageFor(c, "budget", l.key) ?? undefined) : undefined,
      };
    });
    return card({
      id,
      title,
      cap: `${escText(t.title)}, ${escText(lead.stageLabel)}, fiscal ${fy}: ${esc(money(t.total.amount))} (${escText(SCOPE_WORDS[t.scope])}).`,
      body: barRows(rows, undefined, {
        rows: 12,
        noun: dimension === "source" ? "sources" : title.toLowerCase(),
      }),
    });
  };

  // Earlier cycles: the adopted totals the books print, each on its own basis.
  const history =
    cycles.length < 2 && cycle.snapshots.every((s) => s.fiscalYear === fy)
      ? ""
      : (() => {
          const all = cycles.flatMap((cy) =>
            cy.snapshots
              .filter((s) => s.role !== "prior_year_restated" || true)
              .map((s) => ({ cy, s })),
          );
          const years = [...new Set(all.map((x) => x.s.fiscalYear))].sort((a, b) => b - a);
          const rows = years.map((yr) => {
            const at = (stage: string) =>
              [...all].reverse().find((x) => x.s.fiscalYear === yr && x.s.stage === stage);
            const cell = (x: { cy: BudgetCycleFile; s: BudgetSnapshot } | undefined) => {
              const t = x === undefined ? undefined : totalOf(x.s, "spending", "all_funds");
              return t === undefined || x === undefined
                ? `<span class="muted">Not recorded</span>`
                : `${tappable(show(v(t.value.amount)), `Spending, all funds, ${x.s.stageLabel}, fiscal ${yr}`, budgetRows(data, x.cy, t.value.receipt))}${x.s.role === "planned_out_year" ? `<span class="st-sub">planned</span>` : x.s.role === "prior_year_restated" ? `<span class="st-sub">as restated next year</span>` : ""}`;
            };
            return `<tr><th scope="row">Fiscal ${yr}</th><td class="st-num">${cell(at("proposed"))}</td><td class="st-num">${cell(at("adopted"))}</td></tr>`;
          });
          return card({
            id: "history",
            title: "Every budget on file",
            cap: "All-funds spending as each book prints it. Books count funds differently from year to year; the receipts say what each total includes.",
            body: `<div class="st-wrap" tabindex="0" role="region" aria-label="Budgets by year"><table class="st-table"><caption class="sr">Budgets by fiscal year</caption><thead><tr><th scope="col">Year</th><th scope="col" class="st-num">Proposed</th><th scope="col" class="st-num">Adopted</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`,
          });
        })();

  const cross = extras(c.data, c.file).crosscheck;
  const plan = foldedNote({
    title: "Budgets and the Census figures",
    summary:
      "<p>A budget is a plan, set before the year; Census counts what was spent. The two are never added or divided on this site, and their totals differ by design.</p>",
    more: "How they differ",
    details: `${
      cross === null
        ? ""
        : cross.comparisons.length === 0
          ? `<p>${escText(cross.unavailable ?? "")}</p>`
          : cross.comparisons
              .map(
                (x) =>
                  `<p>Fiscal ${x.fiscalYear}: the adopted all-funds budget was ${esc(money(x.budget.amount, { words: true }))}; Census general expenditure was ${esc(money(x.census.amount, { words: true }))}.</p><ul>${x.differences.map((d) => `<li>${noteHtml(d)}</li>`).join("")}</ul>`,
              )
              .join("")
    }${cycle.notes.length === 0 ? "" : `<ul>${cycle.notes.map((n) => `<li>${noteHtml(n)}</li>`).join("")}</ul>`}`,
  });

  return `${pageHead({
    above: `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span><span>${escText(cycle.cycleLabel)}</span></p>`,
    title: "Budget",
    sub: `What ${escText(c.file.place.kind === "city" ? `the ${c.govNoun}` : `${c.name}'s state government`)} proposed and adopted for ${escText(fyWords)}, read from its own budget books.`,
  })}${stack(
    tiles,
    timeline,
    versus,
    executionSection(c),
    capitalLine(c),
    breakdown(
      "spending",
      "department",
      "departments",
      c.file.place.kind === "city" ? "Departments" : "Agencies",
    ),
    breakdown("revenue", "source", "budget-revenue", "Revenue"),
    history,
    plan,
    books(cycle),
  )}`;
}

/** A biennium's label as the page writes it: "2026-28" is "2026–28". */
const bienniumWords = (label: string): string => label.replace("-", "–");

/**
 * The Budget tab of a cycle with no fiscal-year figures: the state budgets for two years at a time
 * and prints no single-year figure (Wyoming, North Dakota, Oregon). Every amount is the biennium's
 * two-year total, labeled so wherever it appears; none is split, halved or shown as a year's.
 */
function bienniumBudgetTab(
  c: Context,
  cycles: readonly BudgetCycleFile[],
  cycle: BudgetCycleFile & { biennium: BudgetBiennium },
): string {
  const data = c.data;
  const b = cycle.biennium;
  const span = `${bienniumWords(b.label)} biennium`;
  const twoYear = `${span}, two-year total`;
  const snaps = [...b.snapshots].sort(
    (x, y) => BUDGET_STAGES.indexOf(x.stage) - BUDGET_STAGES.indexOf(y.stage),
  );
  const adopted = snaps.find((s) => s.stage === "adopted");
  const proposed = [...snaps].reverse().find((s) => s.stage === "proposed");
  const lead = adopted ?? proposed ?? snaps[0];
  if (lead === undefined) return "";
  const both = adopted !== undefined && proposed !== undefined;
  const isCity = c.file.place.kind === "city";
  const who = isCity ? capitalize(`the ${c.govNoun}`) : c.name;
  const vote = cycle.events.find((e) => e.kind === "adopted" && e.status === "scheduled");

  // The two-year totals: spending at each stage, all funds and the general fund, where printed.
  const tiles: Kpi[] = (["all_funds", "general_fund"] as const).flatMap((scope) =>
    (["proposed", "adopted"] as const).flatMap((stage): Kpi[] => {
      const s = stage === "adopted" ? adopted : proposed;
      const t = s === undefined ? undefined : totalOf(s, "spending", scope);
      if (s === undefined || t === undefined) return [];
      const label = `${capitalize(stage)}, ${SCOPE_WORDS[scope]}`;
      return [
        {
          display: amountDisplay("spending", t.value.amount),
          label,
          exactLabel: `${label}, ${twoYear}`,
          receipt: budgetRows(data, cycle, t.value.receipt),
          sub: escText(capitalize(twoYear)),
          accent: s === lead && scope === "all_funds",
        },
      ];
    }),
  );
  if (adopted === undefined)
    tiles.push({
      display: { kind: "not_reported" } as Display,
      label: "Adopted",
      exactLabel: `Adopted, ${twoYear}`,
      receipt: undefined,
      sub: `Not adopted yet${vote === undefined ? "" : `: ${escText(vote.label.toLowerCase())} scheduled for ${esc(date(vote.date))}`}`,
      accent: false,
      pending: "Not yet",
    });
  const kpiRow = kpis(`Budget, ${span}, two-year totals`, tiles);

  const twoYears = note(
    `<p>${esc(who)} budgets for two years at a time: its budget appropriates for the ${escText(span)} as a whole and prints no single-year figure. Every amount on this page is a two-year total for the ${escText(span)}; none is split, halved or shown as one year's.</p>`,
    "Two-year totals only",
  );

  // Proposed versus adopted: every two-year total the books print, side by side, on the same basis only.
  const rowsPV = (["spending", "revenue"] as const).flatMap((m) =>
    (["all_funds", "general_fund", "non_general_fund"] as const).flatMap((sc) => {
      const cells = snaps.map((s) => totalOf(s, m, sc));
      if (cells.every((t) => t === undefined)) return [];
      const a = adopted === undefined ? undefined : totalOf(adopted, m, sc);
      const p = proposed === undefined ? undefined : totalOf(proposed, m, sc);
      const diff =
        a !== undefined && p !== undefined && a.basisKey === p.basisKey
          ? a.value.amount - p.value.amount
          : null;
      return [
        `<tr><th scope="row">${escText(MEASURE_WORDS[m])}, ${escText(SCOPE_WORDS[sc])}</th>${cells
          .map((t) =>
            t === undefined
              ? `<td class="st-num"><span class="muted">Not printed</span></td>`
              : `<td class="st-num">${tappable(amountDisplay(m, t.value.amount), `${MEASURE_WORDS[m]}, ${SCOPE_WORDS[sc]}, ${twoYear}`, budgetRows(data, cycle, t.value.receipt))}</td>`,
          )
          .join(
            "",
          )}${both ? `<td class="st-num">${diff === null ? `<span class="muted">—</span>` : escText(`${diff >= 0 ? "+" : "−"}${money(Math.abs(diff))}`)}</td>` : ""}</tr>`,
      ];
    }),
  );
  const versus = card({
    id: "proposed-adopted",
    title: adopted === undefined ? "Proposed" : "Proposed versus adopted",
    cap: `The ${escText(span)}: two-year totals, as each version of the budget prints them. A difference is shown only between figures on the same basis.${adopted === undefined ? " The adopted budget isn't recorded yet." : ""}`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="Proposed and adopted two-year totals"><table class="st-table"><caption class="sr">Proposed and adopted two-year totals, ${escText(span)}</caption><thead><tr><th scope="col">Two-year total</th>${snaps.map((s) => `<th scope="col" class="st-num">${escText(s.stageLabel)}</th>`).join("")}${both ? `<th scope="col" class="st-num">Adopted minus proposed</th>` : ""}</tr></thead><tbody>${rowsPV.join("")}</tbody></table></div>`,
  });

  // Each table of the leading version (by agency, by fund, by source), with the proposal beside.
  const DIMENSION_TITLES: Record<BudgetTable["dimension"], string> = {
    department: isCity ? "Departments" : "Agencies",
    fund: "By fund",
    source: "Revenue",
    category: "By category",
  };
  const breakdowns = lead.tables
    .filter((t) => t.measure === "spending" || t.measure === "revenue")
    .map((t) => {
      const other =
        lead === adopted && proposed !== undefined
          ? proposed.tables.find(
              (x) =>
                x.measure === t.measure && x.dimension === t.dimension && x.basisKey === t.basisKey,
            )
          : undefined;
      const lines = [...t.lines].sort((x, y) => y.amount - x.amount);
      const max = Math.max(0, ...lines.map((l) => l.amount));
      const rows: BarRow[] = lines.map((l) => {
        const p = other?.lines.find((x) => x.key === l.key);
        const d = p === undefined ? null : l.amount - p.amount;
        return {
          name: escText(l.name),
          small: `${esc(percent(t.total.amount > 0 ? l.amount / t.total.amount : 0))} of the total${d === null || d === 0 ? "" : ` · ${d > 0 ? "+" : "−"}${esc(money(Math.abs(d)))} from the proposal`}${l.original !== l.name && l.original.toLowerCase() !== l.name.toLowerCase() ? ` · printed as “${escText(l.original)}”` : ""}`,
          display: show(v(l.amount)),
          exactLabel: `${l.name}, ${lead.stageLabel}, ${twoYear}`,
          receipt: budgetRows(data, cycle, l.receipt),
          bar: max > 0 && l.amount > 0 ? l.amount / max : null,
          quiet: l.amount < 0,
          href:
            t.dimension === "department" && t.measure === "spending"
              ? (agencyPageFor(c, "budget", l.key) ?? undefined)
              : undefined,
        };
      });
      const title =
        t.measure === "revenue" && t.dimension !== "source"
          ? `Revenue, ${DIMENSION_TITLES[t.dimension].toLowerCase()}`
          : DIMENSION_TITLES[t.dimension];
      return card({
        id: `budget-${t.measure}-${t.dimension}`,
        title,
        cap: `${escText(t.title)}, ${escText(lead.stageLabel)}, ${escText(twoYear)}: ${esc(money(t.total.amount))} (${escText(SCOPE_WORDS[t.scope])}).`,
        body: barRows(rows, undefined, {
          rows: 12,
          noun: t.dimension === "source" ? "sources" : t.dimension === "fund" ? "funds" : "rows",
        }),
      });
    });

  // Every biennium on file: the two-year spending each book prints, all funds where it does.
  const onFile = cycles.filter(isBienniumOnly);
  const history =
    onFile.length < 2
      ? ""
      : (() => {
          const rows = [...onFile].reverse().map((cy) => {
            const cell = (stage: "proposed" | "adopted") => {
              const s = [...cy.biennium.snapshots].reverse().find((x) => x.stage === stage);
              const all = s === undefined ? undefined : totalOf(s, "spending", "all_funds");
              const t =
                all ?? (s === undefined ? undefined : totalOf(s, "spending", "general_fund"));
              return s === undefined || t === undefined
                ? `<span class="muted">Not recorded</span>`
                : `${tappable(show(v(t.value.amount)), `Spending, ${all === undefined ? "general fund" : "all funds"}, ${s.stageLabel}, ${bienniumWords(cy.biennium.label)} biennium, two-year total`, budgetRows(data, cy, t.value.receipt))}${all === undefined ? `<span class="st-sub">general fund</span>` : ""}`;
            };
            return `<tr><th scope="row">${escText(bienniumWords(cy.biennium.label))} biennium</th><td class="st-num">${cell("proposed")}</td><td class="st-num">${cell("adopted")}</td></tr>`;
          });
          return card({
            id: "history",
            title: "Every biennium on file",
            cap: "Two-year spending totals as each book prints them: all funds where the book prints them, otherwise the general fund, as marked. None is split into years.",
            body: `<div class="st-wrap" tabindex="0" role="region" aria-label="Budgets by biennium"><table class="st-table"><caption class="sr">Budgets by biennium, two-year totals</caption><thead><tr><th scope="col">Biennium</th><th scope="col" class="st-num">Proposed</th><th scope="col" class="st-num">Adopted</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`,
          });
        })();

  // Notes: the cycle's, then each version's (a note every version carries is said once).
  const stageNotes = (s: BudgetBienniumSnapshot) =>
    s.notes.filter((n) => !snaps.every((o) => o.notes.includes(n)));
  const shared = lead.notes.filter((n) => snaps.every((o) => o.notes.includes(n)));
  const noteItems = [
    ...cycle.notes,
    ...shared,
    ...snaps.flatMap((s) =>
      stageNotes(s).map(
        // "Proposed: the General Fund only", keeping an acronym's capitals ("LSO's ...").
        (n) =>
          `${capitalize(s.stage)}: ${/^[A-Z][a-z]/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n}`,
      ),
    ),
  ];
  const notes =
    noteItems.length === 0
      ? ""
      : card({
          id: "budget-notes",
          title: "About these figures",
          body: `<ul class="notes">${noteItems.map((n) => `<li>${noteHtml(n)}</li>`).join("")}</ul>`,
        });

  const cross = extras(c.data, c.file).crosscheck;
  const plan = foldedNote({
    title: "Budgets and the Census figures",
    summary:
      "<p>A budget is a plan, set before the years it covers; Census counts what was spent, one fiscal year at a time. The two are never added or divided on this site, and their totals differ by design.</p>",
    more: "Why there is no comparison",
    details: `<p>${escText(cross?.unavailable ?? "Census reports one fiscal year at a time, and a two-year total is never halved or split, so there is no budget figure to set beside Census's.")}</p>`,
  });

  return `${pageHead({
    above: `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span><span>${escText(cycle.cycleLabel)}</span></p>`,
    title: "Budget",
    sub: `What ${escText(isCity ? `the ${c.govNoun}` : `${c.name}'s state government`)} proposed and adopted for the ${escText(span)}, read from its own budget books. ${esc(who)} budgets for two years at a time and prints no single-year figure, so every amount here is a two-year total.`,
  })}${stack(kpiRow, twoYears, budgetTimeline(data, cycle), versus, ...breakdowns, history, notes, plan, books(cycle))}`;
}

/**
 * The books a budget was read from. Each is its own source: the list names it, and every figure's
 * receipt holds its fingerprint. One retrieval date is said once; past five books the rest fold.
 */
function books(cycle: BudgetCycleFile): string {
  const days = [...new Set(cycle.documents.map((d) => d.retrieved))];
  const one = days.length === 1;
  const item = (d: BudgetCycleFile["documents"][number]) =>
    `<li><a href="${escText(d.url)}">${escText(d.title)}</a> (${escText(d.publisher)}${one ? "" : `, retrieved ${esc(date(d.retrieved))}`})</li>`;
  const shown = cycle.documents.length > 7 ? cycle.documents.slice(0, 5) : cycle.documents;
  const rest = cycle.documents.slice(shown.length);
  return card({
    id: "books",
    title: "The books",
    cap: one && days[0] !== undefined ? `Each retrieved ${esc(date(days[0]))}.` : undefined,
    body: `<ul class="notes">${shown.map(item).join("")}</ul>${
      rest.length === 0
        ? ""
        : `<details class="note-more"><summary>${escText(`${rest.length} more books`)}</summary><div class="note-more-body"><ul class="notes">${rest.map(item).join("")}</ul></div></details>`
    }`,
  });
}

// ---------- Workforce ----------

function workforceRows(
  data: SiteData,
  r: WorkforceRecord["receipts"]["totals"] | null,
): string | undefined {
  return r === null ? undefined : sourceRows(data, r.sourceId, r.items, r.note);
}

export function workforceTab(c: Context): string {
  const x = extras(c.data, c.file);
  const payroll = x.payrollFor(c.scope);
  const records = x.workforceFor(c.scope);
  const r = records?.at(-1);
  if (records === null || r === undefined)
    return payroll === null ? "" : payrollTab(c, payroll, "");
  // Under the payroll layer, Census's survey is a section of the page: its cards step down a level.
  const level = payroll === null ? 2 : 3;
  const data = c.data;
  const t = r.totals;
  const rec = workforceRows(data, r.receipts.totals);
  const per1000 =
    r.derived.employeesPer10kResidents.kind === "value" &&
    r.population !== null &&
    t.totalEmployees.kind === "value"
      ? ({
          kind: "value",
          text: (r.derived.employeesPer10kResidents.amount / 10).toFixed(1),
          exact: `${((t.totalEmployees.amount / r.population.count) * 1000).toFixed(2)} per 1,000 residents: ${count(t.totalEmployees.amount)} employees ÷ ${count(r.population.count)} residents (${r.population.area}, July 1, ${r.population.year}) × 1,000`,
          spoken: `${(r.derived.employeesPer10kResidents.amount / 10).toFixed(1)} per 1,000 residents`,
        } as Display)
      : ({ kind: "not_reported" } as Display);
  const big = (display: Display, label: string, receipt?: string) =>
    figure({
      display,
      label: `${label}, ${r.payPeriod}`,
      size: "large",
      receipt,
      whyHref: "/methods/#missing",
    });
  const stats = nstats([
    { value: big(show(t.totalEmployees, "count"), "Employees", rec), label: "Employees" },
    {
      value: big(show(t.fullTimeEquivalent, "count"), "Full-time equivalent", rec),
      label: "Full-time equivalent",
    },
    {
      value: big(show(t.totalMarchPayroll), "March payroll", rec),
      label: "March payroll, a one-month figure",
    },
    {
      value: big(
        per1000,
        "Employees per 1,000 residents",
        workforceRows(data, r.receipts.population),
      ),
      label: "Employees per 1,000 residents",
    },
  ]);
  const schedule =
    t.fullTimeEmployees.kind === "value" && t.partTimeEmployees.kind === "value"
      ? mixBar(
          [
            {
              label: "Full-time",
              value: esc(count(t.fullTimeEmployees.amount)),
              amount: t.fullTimeEmployees.amount,
            },
            {
              label: "Part-time",
              value: esc(count(t.partTimeEmployees.amount)),
              amount: t.partTimeEmployees.amount,
            },
          ],
          `${count(t.fullTimeEmployees.amount)} full-time and ${count(t.partTimeEmployees.amount)} part-time employees`,
        )
      : "";

  // By function, grouped under the site's spending categories.
  let byFunction: string;
  if (r.byFunction.kind === "value") {
    const lines = r.byFunction.lines;
    const groups = new Map<string, { fns: string[]; employees: number; fte: number | null }>();
    for (const f of WORKFORCE_FUNCTIONS) {
      const l = lines[f];
      const emp = l.ft + l.pt;
      if (emp === 0) continue;
      const sf = WORKFORCE_FUNCTION_INFO[f].spendingFunction;
      const g = groups.get(sf) ?? { fns: [], employees: 0, fte: 0 };
      g.fns.push(WORKFORCE_FUNCTION_INFO[f].label);
      g.employees += emp;
      g.fte = g.fte === null || l.fte === null ? null : g.fte + l.fte;
      groups.set(sf, g);
    }
    const total =
      t.totalEmployees.kind === "value"
        ? t.totalEmployees.amount
        : [...groups.values()].reduce((s, g) => s + g.employees, 0);
    const sorted = [...groups].sort((a, b) => b[1].employees - a[1].employees);
    const max = Math.max(0, ...sorted.map(([, g]) => g.employees));
    const kind = c.file.place.kind === "city" ? "city" : "state";
    const spendingHref = `/${scopeBase(c.file, c.scope)}/spending/`;
    byFunction = card({
      id: "by-function",
      level,
      title: "By function",
      cap: `Employees in ${escText(r.payPeriod)}, grouped under the categories of <a href="${escText(spendingHref)}">Where it goes</a>. A different measure and year from the spending figures, so the two are never divided.`,
      body: barRows(
        sorted.map(([sf, g]) => {
          const name = spendingLabel(sf as Parameters<typeof spendingLabel>[0], kind).list;
          // Census's own function names, unless the one name only repeats the category's
          // ("Transit · Transit", "Public hospitals · Hospitals").
          const same =
            g.fns.length === 1 && name.toLowerCase().includes((g.fns[0] ?? "").toLowerCase());
          return {
            name: escText(name),
            small: `${esc(percent(total > 0 ? g.employees / total : 0))} of employees${g.fte === null ? "" : ` · ${esc(count(g.fte))} full-time equivalent`}${same ? "" : ` · ${escText(g.fns.slice(0, 3).join(", "))}${g.fns.length > 3 ? ` and ${g.fns.length - 3} more` : ""}`}`,
            display: show(v(g.employees), "count"),
            exactLabel: `Employees, ${spendingLabel(sf as Parameters<typeof spendingLabel>[0], kind).list}, ${r.payPeriod}`,
            receipt: workforceRows(data, r.receipts.byFunction),
            bar: max > 0 ? g.employees / max : null,
          };
        }),
      ),
    });
  } else {
    byFunction = card({
      id: "by-function",
      level,
      title: "By function",
      body: `<p class="cap">${r.byFunction.kind === "not_applicable" ? "Census lists no functions for this government." : "Census didn't report this government's employees by function for this year."}</p>`,
    });
  }

  const trendPts = records.map((x) => ({
    year: x.year,
    amount: (x.derived.employeesPer10kResidents.kind === "value"
      ? v(x.derived.employeesPer10kResidents.amount / 10)
      : { kind: x.derived.employeesPer10kResidents.kind }) as Amount,
  }));
  const trend =
    trendPts.filter((p) => p.amount.kind === "value").length < 2
      ? ""
      : card({
          id: "workforce-trend",
          level,
          title: "How it has changed",
          cap: "Employees per 1,000 residents each March, with each year's own population.",
          body: trendChart({
            id: "trend-workforce",
            title: "Employees per 1,000 residents",
            points: trendPts,
            valueLabel: "Employees per 1,000 residents",
            format: "number",
            level: level === 2 ? 3 : 4,
          }),
        });
  const notes =
    r.notes.length === 0
      ? ""
      : note(
          `<ul>${r.notes.map((n) => `<li>${noteHtml(n)}</li>`).join("")}</ul>`,
          `Notes on ${r.payPeriod}`,
          level === 2 ? 3 : 4,
        );
  const totals = card({
    id: "workforce-totals",
    level,
    title: r.payPeriod,
    body: `${stats}${schedule}`,
    foot: chips(
      sourceChip(
        data,
        r.receipts.totals.sourceId,
        `Employees and payroll, ${r.payPeriod}`,
        r.receipts.totals.items,
        r.receipts.totals.note,
        "employees",
      ),
    ),
  });
  // The month's totals beside how they have changed, as the other tabs pair a figure with its
  // trend; the full breakdown follows.
  const census = [trend === "" ? totals : grid(2, totals, trend), byFunction, notes];
  if (payroll !== null) return payrollTab(c, payroll, stack(...census));
  // The payroll layer's place on a tab without one: why, or that it hasn't been added yet. Only
  // in the scope a payroll file would describe (a state's or city's own government).
  const own = c.scope === payrollScope(c.file);
  return `${pageHead({
    above: `<p class="stamp"><span class="stamp-dot" aria-hidden="true"></span><span>Pay period ${escText(r.payPeriod)}</span></p>`,
    title: "Workforce",
    // The payroll layer's absence is said at the top too, where a reader who came for agencies
    // and job titles looks: the full reason is the note at the end.
    sub: `Employees of ${esc(c.who)} and their pay for one month, ${escText(r.payPeriod)}, from Census's Annual Survey of Public Employment and Payroll. Payroll is March's, not a year's, and isn't multiplied out.${own ? ` ${escText(capitalFirst(possessiveName(c.name)))} own payroll file, by ${c.file.place.kind === "city" ? "department" : "agency"} and job title, isn't on this site: <a href="#why-payroll">why</a>.` : ""}`,
  })}${stack(...census, own ? payrollGapNote(c) : "")}`;
}

// ---------- Pensions (the Debt tab's other half) ----------

const LEVEL: Partial<Record<Scope, PensionLevel>> = {
  state_government: "state",
  state_and_local: "state_and_local",
};

export function pensionsSection(c: Context): string {
  const file = extras(c.data, c.file).pensionsFor(c.scope);
  if (file === null) return "";
  const data = c.data;
  if ("levels" in (file.years[0] ?? {}))
    return statePensions(c, file as Extract<PensionFile, { funded: unknown }>);
  return cityPensions(c, file as Extract<PensionFile, { censusGovernment: unknown }>, data);
}

function pensionNotes(notes: readonly string[], census: boolean | null): string {
  const extra =
    census === null
      ? ""
      : census
        ? "<li>This is a Census of Governments year: Census counts every system.</li>"
        : "<li>Census counts every system in 2012, 2017 and 2022, and a sample of local systems in other years; sampled figures carry Census's coefficient of variation in their receipts.</li>";
  return `<ul class="notes">${extra}${notes.map((n) => `<li>${noteHtml(n)}</li>`).join("")}</ul>`;
}

function statePensions(c: Context, file: Extract<PensionFile, { funded: unknown }>): string {
  const data = c.data;
  const level = LEVEL[c.scope] ?? "state_and_local";
  const y = file.years.at(-1);
  if (y === undefined) return "";
  const L = y.levels[level];
  const receipt = (measure: string) =>
    sourceRows(
      data,
      y.sourceId,
      [],
      L.cvPercent[measure as keyof typeof L.cvPercent] === null || y.censusOfGovernments
        ? undefined
        : `Census's coefficient of variation for this figure: ${L.cvPercent[measure as keyof typeof L.cvPercent]}%.`,
    );
  const who =
    level === "state" ? "systems the state runs" : "every system in the state, state and local";
  if (L.assets.kind === "not_applicable")
    return card({
      id: "pensions",
      title: "Pensions",
      body: `<p class="cap">No pension systems of this kind: Census lists none for ${esc(c.inName)}.</p>`,
    });
  const funded =
    level === "state" ? file.funded.find((f) => f.surveyYear === y.surveyYear) : undefined;
  const ratio: Display =
    funded?.fundedRatio === null || funded === undefined
      ? { kind: "not_reported" }
      : {
          kind: "value",
          text: percent(funded.fundedRatio),
          exact: `${(funded.fundedRatio * 100).toFixed(1)}%: fiduciary net position ${money(funded.fiduciaryNetPosition.kind === "value" ? funded.fiduciaryNetPosition.amount : 0, { style: "exact" })} ÷ total pension liability ${money(funded.totalPensionLiability.kind === "value" ? funded.totalPensionLiability.amount : 0, { style: "exact" })}, for the ${funded.systemsReporting} of ${funded.systemsTotal} systems that reported both`,
          spoken: `${percent(funded.fundedRatio)} funded`,
        };
  const tiles = kpis(`Pensions, ${y.surveyYear}`, [
    {
      display: show(fromPension(L.assets)),
      label: `Cash and investments, ${y.surveyYear}`,
      exactLabel: `Pension assets, ${who}, ${y.surveyYear}`,
      receipt: receipt("assets"),
      accent: true,
    },
    {
      display: ratio,
      label: "Funded, state-run systems",
      exactLabel: `Funded ratio, ${y.surveyYear}`,
      receipt: sourceRows(
        data,
        y.sourceId,
        ["RP01", "RP15"],
        "GASB 67 fiduciary net position (RP01) and total pension liability (RP15), as each plan reported them to Census.",
      ),
      sub:
        funded === undefined
          ? level === "state"
            ? undefined
            : "Funded status is for state-run systems: see State government"
          : `${funded.systemsReporting} of ${funded.systemsTotal} systems reported, ${funded.assetsCovered === null ? "" : `${percent(funded.assetsCovered)} of assets`}`,
    },
    {
      display: show(fromCount(L.activeMembers), "count"),
      label: "Active members",
      exactLabel: `Active members, ${y.surveyYear}`,
      receipt: receipt("activeMembers"),
    },
    {
      display: show(fromCount(L.beneficiaries), "count"),
      label: "Beneficiaries",
      exactLabel: `Beneficiaries, ${y.surveyYear}`,
      receipt: receipt("beneficiaries"),
    },
  ]);
  const flows = [
    ["Employee contributions", L.employeeContributions, "employeeContributions"],
    ["Government contributions", L.governmentContributions, "governmentContributions"],
    ["Benefits paid", L.benefitsPaid, "benefitsPaid"],
  ] as const;
  const maxFlow = Math.max(0, ...flows.map(([, a]) => (a.kind === "value" ? a.amount : 0)));
  const cash = card({
    id: "pension-cash",
    title: "Money in and out",
    cap: `During ${escText(y.period.split(":")[0] ?? String(y.surveyYear))}, for the ${esc(who)}.`,
    body: barRows(
      flows.map(([label, a, m]) => ({
        name: label,
        display: show(fromPension(a)),
        exactLabel: `${label}, ${y.surveyYear}`,
        receipt: receipt(m),
        bar: a.kind === "value" && maxFlow > 0 ? a.amount / maxFlow : null,
        quiet: m === "benefitsPaid",
      })),
    ),
  });
  const systems =
    level !== "state" || file.systems.length === 0
      ? ""
      : card({
          id: "pension-systems",
          title: "Systems the state runs",
          cap: "Each plan's GASB 67 figures as it reported them to Census. Census estimate marks a figure Census imputed.",
          body: sortTable({
            id: "pension-system-table",
            caption: `State-run pension systems, ${y.surveyYear}`,
            columns: [
              { label: "System" },
              { label: "Assets", numeric: true },
              { label: "Liability", numeric: true },
              { label: "Net position", numeric: true },
              { label: "Funded", numeric: true },
            ],
            rows: file.systems.flatMap((s) => {
              const sy = s.years.find((x) => x.surveyYear === y.surveyYear) ?? s.years.at(-1);
              if (sy === undefined) return [];
              const est = (k: string) =>
                sy.estimated.includes(k as never)
                  ? `<span class="st-sub">Census estimate</span>`
                  : "";
              const cell = (a: PensionAmount, k: string) =>
                `${a.kind === "value" ? esc(money(a.amount)) : `<span class="muted">${a.kind === "not_applicable" ? "Doesn't apply" : "Not reported"}</span>`}${est(k)}`;
              return [
                {
                  name: s.name,
                  cells: [
                    `${escText(s.name)}${sy.surveyYear === y.surveyYear ? "" : `<span class="st-sub">${sy.surveyYear}</span>`}`,
                    cell(sy.assets, "assets"),
                    cell(sy.gasb.totalPensionLiability, "totalPensionLiability"),
                    cell(sy.gasb.fiduciaryNetPosition, "fiduciaryNetPosition"),
                    sy.gasb.fundedRatio === null
                      ? `<span class="muted">Not reported</span>`
                      : esc(percent(sy.gasb.fundedRatio)),
                  ],
                  values: {
                    assets: sy.assets.kind === "value" ? sy.assets.amount : null,
                    funded: sy.gasb.fundedRatio,
                  },
                },
              ];
            }),
            sorts: [
              { id: "assets", label: "Largest" },
              { id: "name", label: "Name" },
              { id: "funded", label: "Funded" },
            ],
          }),
          foot: chips(
            sourceChip(
              data,
              file.sourceIds.find(
                (id) => id.includes("units") && id.endsWith(String(y.surveyYear)),
              ) ?? y.sourceId,
              `Pension systems, ${y.surveyYear}`,
              ["RP01", "RP15"],
              "Each system's row in Census's pension unit file: cash and investments, and the GASB 67 total pension liability (RP15) and fiduciary net position (RP01) the plan reported.",
              "systems",
            ),
          ),
        });
  return `${tiles}${cash}${systems}${card({ id: "pension-notes", title: "About these pension figures", body: pensionNotes([...y.notes, ...file.notes].slice(0, 12), y.censusOfGovernments), foot: chips(sourceChip(data, y.sourceId, `Public pensions, ${y.surveyYear}`, [], undefined, "pensions")) })}`;
}

function cityPensions(
  c: Context,
  file: Extract<PensionFile, { censusGovernment: unknown }>,
  data: SiteData,
): string {
  const y = file.years.at(-1);
  if (y === undefined) return "";
  const src = file.sourceIds.at(-1) ?? "";
  const rec = sourceRows(
    data,
    src,
    [],
    `Census's ${y.surveyYear} pension unit file: the systems Census files under ${file.censusGovernment.name}.`,
  );
  const f = y.funded;
  const ratio: Display =
    f.fundedRatio === null
      ? { kind: "not_reported" }
      : {
          kind: "value",
          text: percent(f.fundedRatio),
          exact: `${(f.fundedRatio * 100).toFixed(1)}% funded, for the ${f.systemsReporting} of ${f.systemsTotal} systems that reported both GASB 67 figures`,
          spoken: `${percent(f.fundedRatio)} funded`,
        };
  const tiles = kpis(`Pensions, ${y.surveyYear}`, [
    {
      display: show(fromPension(y.assets)),
      label: `Cash and investments, ${y.surveyYear}`,
      exactLabel: `Pension assets, ${y.surveyYear}`,
      receipt: rec,
      accent: true,
    },
    {
      display: ratio,
      label: "Funded",
      exactLabel: `Funded ratio, ${y.surveyYear}`,
      receipt: rec,
      sub: `${f.systemsReporting} of ${f.systemsTotal} systems reported`,
    },
    {
      display: show(fromCount(y.activeMembers), "count"),
      label: "Active members",
      exactLabel: `Active members, ${y.surveyYear}`,
      receipt: rec,
    },
    {
      display: show(fromCount(y.beneficiaries), "count"),
      label: "Beneficiaries",
      exactLabel: `Beneficiaries, ${y.surveyYear}`,
      receipt: rec,
    },
  ]);
  const systems = card({
    id: "pension-systems",
    title: `The ${c.govNoun}'s own systems`,
    cap: `${y.systemsInFile} of ${y.systemsExpected} expected systems are in Census's file for ${y.surveyYear}. Workers in state-run systems are counted in the state's figures, not here.`,
    body: `<ul class="notes">${file.systems
      .map((s) => {
        const sy = s.years.find((x) => x.surveyYear === y.surveyYear);
        return `<li>${escText(s.name)}: ${sy === undefined ? "not in this year's file" : sy.assets.kind === "value" ? `${esc(money(sy.assets.amount))} in assets${sy.gasb.fundedRatio === null ? "" : `, ${esc(percent(sy.gasb.fundedRatio))} funded`}` : "assets not reported"}</li>`;
      })
      .join("")}</ul>`,
  });
  return `${tiles}${systems}${card({ id: "pension-notes", title: "About these pension figures", body: pensionNotes([...y.notes, ...file.notes].slice(0, 12), null) })}`;
}

// ---------- Overview link cards (the lead's note: data-driven) ----------

export function extraLinkCards(
  c: Context,
  href: (key: "agencies" | "budget" | "workforce" | "debt") => string,
): string[] {
  const x = extras(c.data, c.file);
  const cards: string[] = [];
  const cb = x.checkbook;
  const y = cb?.years.find((yy) => yy.fiscalYear === cb.coverage.latestCompleteYear);
  const cbWords = agencyWords(cb, c.file.place.kind === "city");
  if (cb !== null && y !== undefined)
    cards.push(
      linkCard({
        href: href("agencies"),
        eyebrow: `${capitalWord(cbWords.many)} & payees`,
        big: money(y.total),
        text: `paid in ${escText(y.label.replace(/^\w/, (m) => m.toLowerCase()))}, by ${esc(count(y.byAgency.length))} ${escText(cbWords.many)}, from the checkbook`,
      }),
    );
  const cycle = x.budgets.at(-1);
  // A biennium-only cycle has no fiscal-year figure for this card: it is left out (the Budget tab
  // and the Overview's notes still link to the two-year totals).
  if (cycle !== undefined && !isBienniumOnly(cycle)) {
    const fy = budgetYear(cycle);
    const snaps = cycle.snapshots.filter((s) => s.fiscalYear === fy);
    const adopted = snaps.find((s) => s.stage === "adopted");
    const proposed = [...snaps].reverse().find((s) => s.stage === "proposed");
    const t = totalOf(adopted ?? proposed ?? snaps[0]!, "spending", "all_funds");
    const next = [...cycle.events]
      .filter((e) => e.status === "scheduled")
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    cards.push(
      linkCard({
        href: href("budget"),
        eyebrow: "Budget",
        big: t === undefined ? `Fiscal ${fy}` : money(t.value.amount),
        text: `${adopted !== undefined ? "adopted" : "proposed"} for fiscal ${fy}, all funds${adopted !== undefined && proposed !== undefined ? ", proposed versus adopted and the timeline" : next === undefined ? "" : `; next: ${escText(next.label.toLowerCase())}, ${esc(date(next.date))}`}`,
      }),
    );
  }
  const wf = x.workforceFor(c.scope)?.at(-1);
  if (wf !== undefined && wf.totals.totalEmployees.kind === "value")
    cards.push(
      linkCard({
        href: href("workforce"),
        eyebrow: "Workforce",
        big: count(wf.totals.totalEmployees.amount),
        text: `employees in ${escText(wf.payPeriod)}, by function, from Census`,
      }),
    );
  return cards;
}

export { grid, gapList, type GapItem };
