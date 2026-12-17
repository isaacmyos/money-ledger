// /audit-findings/: what each state's and city's latest single audit reported, in two tables the
// reader can sort by name, findings, material weaknesses or repeat findings. Name order comes
// first and nothing is ranked: counts reflect the size of a government's federal programs and
// how its auditor writes findings as much as its controls, and the page says so before the tables.
import type { FindingsSummary } from "../../schema/findings.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { page } from "../ui/components/frame.ts";
import { section } from "../ui/components/layout.ts";
import { sortTable, type SortRow } from "../ui/components/sort-table.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { count, money, show } from "../ui/format.ts";
import { figure } from "../ui/figure.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import type { SiteData } from "./data.ts";
import { coverageNotes, NATIONAL_PATH, termsFor } from "./findings-card.ts";
import { FINDINGS_CSS_PATH } from "./findings-parts.ts";
import { auditPeriod, findingsPath } from "./findings-words.ts";
import { sourceChip } from "./receipts.ts";

type Entry = FindingsSummary["places"][number];

const SORTS = [
  { id: "name", label: "Name" },
  { id: "findings", label: "Findings" },
  { id: "mw", label: "Material weaknesses" },
  { id: "repeat", label: "Repeat findings" },
] as const;

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function rows(data: SiteData, entries: readonly Entry[]): SortRow[] {
  const byId = new Map(data.places.map((p) => [p.place.id, p]));
  return entries.flatMap((e): SortRow[] => {
    const place = byId.get(e.placeId);
    if (place === undefined) return [];
    const where = state(data, place);
    const latest = e.latest;
    const period =
      latest === null
        ? null
        : auditPeriod({ fiscalYearStart: start(data, e), fiscalYearEnd: latest.fiscalYearEnd });
    // An audit of two years (Montana's) says so in its own row, where its counts are read (M11).
    const sub =
      period === null
        ? where
        : [where, `${capital(period.short)}${period.twoYears ? ", one audit of two years" : ""}`]
            .filter((s) => s !== "")
            .join(" · ");
    // Every place has an Audits tab; without an audit it says why.
    const href = `/${findingsPath(place.place.slug)}/`;
    const head = `<a href="${esc(href)}">${esc(place.place.name)}</a><span class="st-sub">${esc(sub)}</span>`;
    if (latest === null)
      return [
        {
          name: place.place.name,
          cells: [head],
          values: {},
          note: `<span class="muted">No single audit in the Clearinghouse for these years</span>`,
        },
      ];
    const c = latest.counts;
    return [
      {
        name: place.place.name,
        cells: [
          head,
          count(c.findings),
          count(c.materialWeaknesses),
          count(c.repeatFindings),
          `<span title="${esc(money(latest.totalFederalExpended, { style: "exact" }))}">${esc(money(latest.totalFederalExpended))}</span>`,
        ],
        values: { findings: c.findings, mw: c.materialWeaknesses, repeat: c.repeatFindings },
      },
    ];
  });
}

/** The fiscal year's start for an audit in the summary, from the place's own findings file. */
function start(data: SiteData, e: Entry): string {
  const audit = data.findings.byPlace
    .get(e.placeId)
    ?.audits.find((a) => a.reportId === e.latest?.reportId);
  return audit?.fiscalYearStart ?? e.latest?.fiscalYearEnd ?? "";
}

function state(data: SiteData, place: PlaceFile): string {
  if (place.place.kind !== "city") return "";
  return data.places.find((p) => p.place.id === place.place.stateId)?.place.name ?? "";
}

function placesTable(data: SiteData, kind: "state" | "city", summary: FindingsSummary): string {
  const entries = summary.places.filter((p) => p.placeKind === kind);
  const word = kind === "state" ? "State" : "City";
  return sortTable({
    id: `${kind}-findings`,
    caption:
      kind === "state"
        ? "States and DC: what each latest single audit reported"
        : "Cities: what each latest single audit reported",
    columns: [
      { label: word },
      { label: "Findings", numeric: true },
      { label: "Material weaknesses", numeric: true },
      { label: "Repeat findings", numeric: true },
      { label: "Federal spending audited", numeric: true },
    ],
    rows: rows(data, entries),
    sorts: SORTS,
  });
}

/** The places whose latest audit covers two fiscal years, by name. */
function twoYearAudits(data: SiteData, summary: FindingsSummary): string[] {
  const byId = new Map(data.places.map((p) => [p.place.id, p.place.name]));
  return summary.places
    .filter(
      (e) =>
        e.latest !== null &&
        auditPeriod({ fiscalYearStart: start(data, e), fiscalYearEnd: e.latest.fiscalYearEnd })
          .twoYears,
    )
    .map((e) => byId.get(e.placeId) ?? e.placeId);
}

function totals(data: SiteData, summary: FindingsSummary): string {
  const t = summary.totals.latestAudits;
  const twoYears = twoYearAudits(data, summary);
  const stat = (label: string, n: number) =>
    `<div class="stat"><p class="stat-label">${esc(label)}</p>${figure({
      display: show({ kind: "value", amount: n }, "count"),
      label: `${label}, latest audits`,
      size: "medium",
    })}</div>`;
  return `<div class="card af-card">
<p class="af-kicker">The latest audit of each of ${summary.totals.placesWithAudits} governments</p>
<div class="stats af-stats">${stat("Findings", t.findings)}${stat("Material weaknesses", t.materialWeaknesses)}${stat("Repeat findings", t.repeatFindings)}</div>
<p class="af-detail">The audits covered ${esc(money(t.totalFederalExpended, { words: true }))} of federal spending.${twoYears.length === 0 ? "" : ` ${esc(twoYears.join(" and "))}'s latest audit covers two fiscal years, and its findings count in these totals.`}</p>
</div>`;
}

function readWithCare(): string {
  return `<div class="af-about">
<h2 class="block-title">Read the counts with care</h2>
<p>More findings can reflect a larger or more complex set of federal programs, or a stricter auditor, not just weaker controls. Auditors also split problems differently: one may write a finding for each program, another one finding across many. The counts show what each audit reported. They aren't a ranking, and the lists start in name order.</p>
${coverageNotes(`
<li>Fiscal years end on different dates, so the latest audits cover different months. Montana audits two fiscal years at once.</li>`)}
</div>`;
}

function intro(): string {
  const t = termsFor("af-national");
  return `<header class="intro"><p class="answer-context">What auditors found</p><h1 class="intro-title">What auditors found in every state and city</h1><p class="intro-lede">A government that spends more than a set amount of federal grant money in a year must have a ${t("single-audit", "single audit")} of its federal programs. Here is what each state's and city's latest one reported.</p></header>`;
}

export function renderFindingsNational(data: SiteData, summary: FindingsSummary): string {
  const chipId = summary.sourceIds.find((id) => id.includes("general")) ?? summary.sourceIds[0];
  const chip =
    chipId === undefined
      ? ""
      : sourceChip(data, chipId, "Single audits of every state and city", [], undefined, "audits");
  const t = termsFor("af-national-body");
  const cityAudits = summary.places.filter((p) => p.placeKind === "city" && p.latest !== null);
  const clean = cityAudits.filter((p) => p.latest?.counts.findings === 0).length;
  const body = `${intro()}
<div class="columns"><div class="column">${totals(data, summary)}</div><div class="column">${readWithCare()}</div></div>
${section({
  id: "states",
  title: "States and DC",
  body: `<p class="section-intro">The state government's latest audit. Tap a state for every finding, with the ${t("material-weakness", "material weaknesses")}, ${t("significant-deficiency", "significant deficiencies")} and ${t("questioned-costs", "questioned costs")} marked.</p>${placesTable(data, "state", summary)}`,
})}
${section({
  id: "cities",
  title: "Cities",
  body: `<p class="section-intro">The city government's latest audit. For ${clean} of the ${cityAudits.length} cities, it reported no findings.</p>${placesTable(data, "city", summary)}`,
})}
<p class="block-note">${icon("info", "icon")}<span>${esc(summary.note)}</span></p>
${chip === "" ? "" : `<div class="row">${chip}</div>`}`;
  return page({
    title: "What auditors found",
    description:
      "What the latest single audit of each state's and city's federal programs reported: findings, material weaknesses and repeat findings, each linked to the auditor's report.",
    body,
    cssHref: FINDINGS_CSS_PATH,
    stamp: dataStamp({ through: "the latest audits", updated: data.updated }),
  });
}

export function findingsNationalPage(data: SiteData): { path: string; html: string }[] {
  const summary = data.findings.summary;
  return summary === null
    ? []
    : [{ path: NATIONAL_PATH, html: renderFindingsNational(data, summary) }];
}
