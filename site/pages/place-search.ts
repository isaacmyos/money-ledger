// A place's own search index, /data/search/<id>.json: what the header's search adds on the place's
// pages (site/ui/search-rank.ts reads it; the tab bar names it). Built from the same plans the
// pages are, so every row links to a page the build writes:
//
// - agencies: the checkbook's payers in the latest complete year, in the place's own word
//   (Kansas City's cost centers, agency-words.ts), linked to the agency's joined page where the
//   crosswalk has one (pages/agencies.ts), else to who each paid; the payroll file's agencies (to
//   the joined page too, when the checkbook's row doesn't already lead there) and the divisions
//   with a page under Workforce;
// - payees: the largest organizations in the payee ledger, with their page or their row in the
//   table of every payee; the table itself is searched for any other name ("every payee" row);
// - job titles from the payroll file, with their page or their row in the list of every title;
// - every local government in a state's Local tab, with its page or its row in the table;
// - the place's tabs, and the tables of every payee and every job title;
// - on the Audits tab, its subrecipients' single audits and its state auditor's reports.
//
// Privacy: payees come from the ledger, which holds organizations only; payroll gives agencies and
// job titles, never a person's name.
import { F, type LocalUnit } from "../../schema/local.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { count, money } from "../ui/format.ts";
import { fromPlace, type PlaceIndex, type PlaceRow } from "../ui/search-rank.ts";
import { agencyWords, capitalWord } from "./agency-words.ts";
import { agencyPageFor } from "./agencies-paths.ts";
import { cities, states, type SiteData } from "./data.ts";
import { extras, payrollScope } from "./extras-data.ts";
import { leadYear, localFile, localHref, localPlan, typeWord } from "./local.ts";
import { placeSearchPath } from "./place-search-path.ts";
import { grantsFile, grantsHref } from "./grants.ts";
import { contractsFile, contractsHref, contractsTitle } from "./contracts-data.ts";
import { rowAnchor, taxBreaksFile, taxBreaksHref } from "./tax-breaks-data.ts";
import { capitalFile, capitalHref, capitalTitle } from "./capital-data.ts";
import { depthSearchRows } from "./findings-depth.ts";
import { agencyFilterHref, payeeLedger, payeePageHref, payeePlan, payeesHref } from "./payees.ts";
import {
  agencyHref,
  divisionHref,
  groupingOf,
  hasJobs,
  jobHref,
  jobsHref,
  pagePlan,
  unitOf,
} from "./payroll.ts";
import { placeScopes, scopeBase, tabsFor, type TabKey } from "./tabs.ts";

/** Payees listed by name in the index, largest over every year first; the table has the rest. */
export const SEARCH_PAYEES = 300;
/** Bytes, gzipped, the largest place's index may take (tests/site/place-search.test.ts). */
export const PLACE_SEARCH_BUDGET = 150_000;

/** Words a reader might type for a tab, beside its label. */
const TAB_WORDS: Readonly<Record<TabKey, string>> = {
  overview: "Key figures",
  revenue: "Revenue, taxes",
  spending: "Spending by function",
  budget: "Proposed and adopted budget",
  agencies: "Payees, checkbook payments",
  workforce: "Employees, payroll, salaries",
  debt: "Debt and pensions",
  "federal-money": "Federal grants and awards",
  audits: "Single audit findings",
  transparency: "What the state publishes",
  local: "Counties, cities, townships, school districts",
  cities: "Cities on this site",
  sources: "Sources, receipts, downloads",
};

const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const and = (words: readonly string[]): string =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

// The build checks every index's links, then writes them: built once a place.
const built = new WeakMap<SiteData, WeakMap<PlaceFile, PlaceIndex | null>>();

export function placeSearchIndex(data: SiteData, file: PlaceFile): PlaceIndex | null {
  const forData = built.get(data) ?? new WeakMap<PlaceFile, PlaceIndex | null>();
  built.set(data, forData);
  const hit = forData.get(file);
  if (hit !== undefined) return hit;
  const index = buildIndex(data, file);
  forData.set(file, index);
  return index;
}

function buildIndex(data: SiteData, file: PlaceFile): PlaceIndex | null {
  const [main] = placeScopes(file);
  if (main === undefined || file.place.kind === "federal") return null;
  const isCity = file.place.kind === "city";
  const x = extras(data, file);
  const rows: PlaceRow[] = [];
  const find: PlaceIndex["find"] = {};
  const agencyLabels: string[] = [];

  // The checkbook's payers.
  const cb = x.checkbook;
  const ledger = cb === null ? null : payeeLedger(data, file.place.id);
  if (cb !== null) {
    const words = agencyWords(cb, isCity);
    agencyLabels.push(words.many);
    const y =
      cb.years.find((v) => v.fiscalYear === cb.coverage.latestCompleteYear) ?? cb.years.at(-1);
    const filtered = new Set(ledger?.agencies.map((a) => a.id) ?? []);
    if (y !== undefined)
      for (const a of [...y.byAgency].sort((p, q) => q.amount - p.amount))
        rows.push([
          "a",
          a.name.replace(/\s+/g, " ").trim(),
          `${capitalWord(words.one)} · paid ${money(a.amount)} in fiscal ${y.fiscalYear}`,
          agencyPageFor({ file, data }, "checkbook", a.id) ??
            (filtered.has(a.id)
              ? agencyFilterHref({ file }, a.id)
              : `/${file.place.slug}/agencies/#agencies`),
        ]);
  }

  // The payroll file's agencies, divisions with a page, and job titles.
  const scope = payrollScope(file);
  const p = x.payrollFor(scope);
  const at = { file, scope };
  if (p !== null) {
    const one = isCity ? "department" : "agency";
    agencyLabels.push(isCity ? "departments" : "agencies");
    const plan = pagePlan(p);
    const [, units] = unitOf(p);
    // An agency's joined page (pages/agencies.ts) once per index: a payroll row leads to it unless
    // the checkbook's row already does, and then to the agency's Workforce page.
    const joined = new Set(rows.map((r) => r[3]));
    for (const a of p.latest.agencies) {
      const grouping = groupingOf(p, a.id) !== null;
      const page = agencyPageFor({ file, data }, "payroll", a.id);
      rows.push([
        "a",
        a.name,
        `${grouping ? "Payroll grouping" : capitalWord(one)} · ${count(a.n)} ${units} on the payroll`,
        page !== null && !joined.has(page) ? page : agencyHref(at, a),
      ]);
      if (page !== null) joined.add(page);
      for (const d of a.divisions ?? [])
        if (plan.divisions.has(`${a.id}/${d.id}`))
          rows.push([
            "a",
            d.name,
            `${capitalWord(p.labels.division.one)} of ${a.name}`,
            divisionHref(at, a, d),
          ]);
    }
    if (hasJobs(p)) {
      find.j = jobsHref(at);
      for (const j of [...p.latest.jobs].sort((a, b) => b.n - a.n))
        rows.push([
          "j",
          j.name,
          `${count(j.n)} ${units}`,
          ...(plan.jobs.has(j.id) ? [jobHref(at, j)] : []),
        ] as PlaceRow);
    }
  }

  // Payees: the largest organizations; the table finds the rest.
  if (cb !== null && ledger !== null) {
    find.p = payeesHref({ file });
    const plan = payeePlan(ledger);
    const first = ledger.years[0]?.fiscalYear;
    const last = ledger.years.at(-1)?.fiscalYear;
    const span = first === last ? `fiscal ${first}` : `fiscal ${first} to ${last}`;
    ledger.payees
      .map((r, i) => ({ r, i, total: sumOf(r[2]) }))
      .filter((v) => v.total > 0)
      .sort((a, b) => b.total - a.total || a.i - b.i)
      .slice(0, SEARCH_PAYEES)
      .forEach(({ r, i, total }) => {
        const page = plan.payees.get(i);
        rows.push([
          "p",
          r[0].replace(/\s+/g, " ").trim(),
          `${r[1] === "g" ? "Government" : "Organization"} · ${money(total)}, ${span}`,
          ...(page === undefined ? [] : [payeePageHref({ file }, page)]),
        ] as PlaceRow);
      });
  }

  // Every local government in a state's Local tab.
  const lf = file.place.kind === "state" ? localFile(data, file.place.id) : null;
  if (lf !== null) {
    find.l = localHref({ file });
    const plan = localPlan(data, lf);
    const lead = leadYear(lf);
    const size = (u: LocalUnit) =>
      (u.f.find((r) => r[F.year] === lead) ?? u.f.at(-1))?.[F.spending] ?? 0;
    lf.units
      .map((u, i) => ({ u, i, s: size(u) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .forEach(({ u, i }) => {
        const href = plan.links.get(i);
        rows.push([
          "l",
          u.name,
          `${typeWord(u.type)}${u.county === "" || u.type === "county" ? "" : `, ${u.county} County`}`,
          ...(href === undefined ? [] : [href]),
        ] as PlaceRow);
      });
  }

  // The place's tabs, and the tables behind them.
  for (const t of tabsFor(data, file, main))
    rows.push([
      "t",
      t.key === "overview" ? `${file.place.name} overview` : t.label,
      t.key === "agencies" && cb !== null
        ? `${capitalWord(agencyWords(cb, isCity).many)}, payees, checkbook payments`
        : TAB_WORDS[t.key],
      `/${t.path}/`,
    ]);
  if (placeScopes(file).includes("state_and_local") && main !== "state_and_local")
    rows.push([
      "t",
      `${file.place.name} state and local governments`,
      "Overview, every government in the state together",
      `/${scopeBase(file, "state_and_local")}/`,
    ]);
  if (find.p !== undefined) rows.push(["t", "Every payee", "Payees tab, the whole table", find.p]);
  // The Grants page; its recipients with a page are payees with pages, listed above.
  if (grantsFile(data, file.place.id) !== null)
    rows.push([
      "t",
      "Grants to organizations",
      "Payees tab, grants by year with the largest recipients",
      grantsHref({ file }),
    ]);
  // The Contracts page, where the place's own contract data is built.
  const contracts = contractsFile(data, file.place.id);
  if (contracts !== null)
    rows.push([
      "t",
      contractsTitle(contracts),
      "Payees tab, contracts by year, agency and vendor",
      contractsHref({ file }),
    ]);
  // A state's tax expenditure report, and each tax break in it, by its row on the page.
  const taxBreaks = taxBreaksFile(data, file.place.id);
  if (taxBreaks !== null) {
    const href = taxBreaksHref({ file });
    rows.push(["t", "Tax breaks", "Revenue tab, the state's tax expenditure report", href]);
    for (const t of taxBreaks.tables)
      t.rows.forEach((r, i) =>
        rows.push(["t", r.name, `Tax break, ${t.tax}`, `${href}#${rowAnchor(t, i)}`]),
      );
  }
  // The place's own capital budget, plan or projects.
  const capital = capitalFile(data, file.place.id);
  if (capital !== null)
    rows.push([
      "t",
      capitalTitle(capital),
      "Budget tab, capital projects by year and agency",
      capitalHref({ file }),
    ]);
  if (find.j !== undefined && p !== null)
    rows.push(["t", `Every ${p.labels.job.one}`, "Workforce tab, the whole list", find.j]);
  // The Audits tab's two blocks beyond the place's own audit (findings-depth.ts).
  rows.push(...depthSearchRows(data, file));

  const labels: PlaceIndex["labels"] = {};
  const agencyWordsAll = [...new Set(agencyLabels)];
  if (agencyWordsAll.length > 0) labels.agency = capitalWord(and(agencyWordsAll));
  if (p !== null && hasJobs(p)) labels.job = capitalWord(p.labels.job.many);
  const base = `/${file.place.slug}/`;
  const short = rows.map(([k, name, sub, href]): PlaceRow =>
    href === undefined
      ? [k, name, sub]
      : [k, name, sub, href.startsWith(base) ? href.slice(base.length) : href],
  );
  return { name: file.place.name, base, labels, find, rows: short };
}

/** Every state's and city's index, by the path the tab bar names. */
export function placeSearchFiles(data: SiteData): { path: string; body: string }[] {
  return [...states(data), ...cities(data)].flatMap((file) => {
    const index = placeSearchIndex(data, file);
    return index === null
      ? []
      : [{ path: placeSearchPath(file.place.id).slice(1), body: JSON.stringify(index) }];
  });
}

/** Every address an index row leads to, the way the reader's browser will ask for it. */
export function placeSearchHrefs(index: PlaceIndex): string[] {
  return fromPlace(index).map((r) => r.href);
}

/**
 * Rows that would lead nowhere: an address whose page the build doesn't write (pages: paths
 * without slashes at either end, as RenderedPage has them), or a row with no address and no
 * table to search. The build fails on any.
 */
export function placeSearchProblems(data: SiteData, pages: ReadonlySet<string>): string[] {
  return [...states(data), ...cities(data)].flatMap((file) => {
    const index = placeSearchIndex(data, file);
    if (index === null) return [];
    const missing = index.rows
      .filter(([k, , , href]) => href === undefined && (k === "t" || index.find[k] === undefined))
      .map(([, name]) => `${file.place.id}: "${name}" has no address`);
    const broken = placeSearchHrefs(index)
      .filter((h) => !pages.has(h.replace(/[?#].*$/, "").replace(/^\/|\/$/g, "")))
      .map((h) => `${file.place.id}: ${h} is not a page`);
    return [...missing, ...broken];
  });
}
