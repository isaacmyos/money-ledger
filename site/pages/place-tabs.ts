// Every page of a place, in the redesign's tab frame (docs/redesign-2026-12.md §4, §5): each tab
// it has (tabsFor() decides which, so none is ever empty) as its own static page, which works
// without JavaScript and can be linked to, and the pages under its tabs (site/layers.ts). Most
// tabs are their own modules; the two short ones, Debt and Federal money, are here. The figures
// and their rules (missing is never zero, estimates said up front, no change across an estimated
// or understated year) come from place.ts.
import type { PlaceFile, Scope } from "../../schema/types.ts";
import { layerPages } from "../layers.ts";
import { pageHead, stack } from "../ui/components/kit.ts";
import { section } from "../ui/components/layout.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { esc } from "../ui/html.ts";
import { renderCategoryTab } from "./category-tabs.ts";
import { citiesPage } from "./cities-tab.ts";
import { cities, type SiteData } from "./data.ts";
import { agenciesTab, budgetTab, pensionsSection, workforceTab } from "./extra-tabs.ts";
import { agenciesGapTab, budgetGapTab } from "./gap-tabs.ts";
import { localGapTab, localTab } from "./local.ts";
import { renderOverview } from "./overview-tab.ts";
import {
  debt,
  flowsSection,
  makeContext,
  switcher,
  type Context,
  type RenderedPage,
  type SubPage,
} from "./place.ts";
import { asof, frame } from "./place-frame.ts";
import { renderSources } from "./sources-tab.ts";
import { placeScopes, tabsFor, type TabKey } from "./tabs.ts";

// ---------- Debt and Federal money ----------

function renderDebt(c: Context): string {
  const pensions = pensionsSection(c);
  const title = pensions === "" ? "Debt" : "Pensions and debt";
  const head = pageHead({
    above: asof(c),
    title,
    sub:
      pensions === ""
        ? `What ${esc(c.who)} owed at the end of each fiscal year, from Census.`
        : `What ${esc(c.who)} owed on bonds and other borrowing, from Census's finance survey, and its public pension systems, from Census's pension survey. Two surveys, each with its own year; pension figures are never added to debt.`,
    control: switcher(c),
  });
  return frame(
    c,
    "debt",
    pensions === "" ? "Debt" : "Pensions & debt",
    `Debt outstanding for ${c.who}, each year, from Census${pensions === "" ? "" : ", and its public pensions"}.`,
    `${head}${stack(
      debt(c),
      pensions === "" ? "" : section({ id: "pensions", title: "Pensions", body: pensions }),
    )}`,
  );
}

function renderFederalMoney(c: Context): string {
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  if (flows === undefined) return "";
  // USAspending's federal fiscal year, not the Census year the other tabs' stamp names.
  const head = pageHead({
    above: dataStamp({
      through: `federal fiscal ${flows.fiscalYear}`,
      updated: c.data.updated,
      href: "/corrections/",
    }),
    title: "Federal money",
    sub: `Federal awards obligated for work in ${esc(c.inName)}, from USAspending. A different measure and year from the Census figures on the other tabs.`,
  });
  return frame(
    c,
    "federal-money",
    "Federal money",
    `Federal grants, contracts and other awards for work in ${c.inName}, by program and type, from USAspending.`,
    `${head}${flowsSection(c, flows)}`,
  );
}

// ---------- Every page of a place ----------

/** A tab built from a dataset beyond Census finances, in the place's frame; "" without a body. */
function renderExtra(
  c: Context,
  key: TabKey,
  title: string,
  body: string,
  description: string,
): string {
  return body === "" ? "" : frame(c, key, title, description, body);
}

/** Each tab's own page, or "" where the place has nothing for it. */
const TAB_PAGES: Record<TabKey, (c: Context) => string> = {
  overview: renderOverview,
  revenue: (c) => renderCategoryTab(c, "revenue"),
  spending: (c) => renderCategoryTab(c, "spending"),
  debt: renderDebt,
  "federal-money": renderFederalMoney,
  cities: (c) => {
    const p = citiesPage(c);
    return frame(c, "cities", p.title, p.description, p.body);
  },
  sources: renderSources,
  // The Budget, Payees and Local tabs say why when the place has no data for them (gap-tabs.ts).
  agencies: (c) =>
    renderExtra(
      c,
      "agencies",
      "Agencies & payees",
      agenciesTab(c),
      `Who ${c.name}'s government paid, by agency, category and payee, from its checkbook. People are never named.`,
    ) ||
    renderExtra(
      c,
      "agencies",
      "Agencies & payees",
      agenciesGapTab(c),
      `Why there's no checkbook for ${c.inName} on this site, where to look for it, and what the site shows instead.`,
    ),
  workforce: (c) =>
    renderExtra(
      c,
      "workforce",
      "Workforce",
      workforceTab(c),
      `Employees and March payroll of ${c.who}, by function, from Census.`,
    ),
  budget: (c) =>
    renderExtra(
      c,
      "budget",
      "Budget",
      budgetTab(c),
      `What ${c.name}'s government proposed and adopted, with the timeline, departments and revenue, from its budget books.`,
    ) ||
    renderExtra(
      c,
      "budget",
      "Budget",
      budgetGapTab(c),
      `Why there's no budget for ${c.inName} on this site, where to look for it, and what the site shows instead.`,
    ),
  local: (c) =>
    renderExtra(
      c,
      "local",
      "Local governments",
      localTab(c),
      `Every county, city, township, special district and school district in ${c.name}: spending, revenue, debt and employees by year, from Census.`,
    ) ||
    renderExtra(
      c,
      "local",
      "Local governments",
      localGapTab(c),
      `Why ${c.name}'s local governments aren't on this site yet, and what it shows instead.`,
    ),
  // Written by their own modules: the Audits pages (findings-place.ts) and a state's
  // Transparency page (transparency-state.ts).
  audits: () => "",
  transparency: () => "",
};

/**
 * The pages under a tab beyond its own: the site layers' (site/layers.ts), and the Cities page,
 * which keeps its address under the Local tab for a state that has one (tabs.ts).
 */
function subPages(c: Context, tab: TabKey): SubPage[] {
  const pages = layerPages(c, tab);
  if (tab === "local" && cities(c.data).some((x) => x.place.stateId === c.file.place.id))
    pages.push(citiesPage(c));
  return pages;
}

/** Every page for one place: its Overview and tabs, per scope where a tab has one. */
export function renderPlace(data: SiteData, file: PlaceFile): RenderedPage[] {
  const pages: RenderedPage[] = [];
  placeScopes(file).forEach((scope, i) => {
    const c = makeContext(data, file, scope);
    for (const tab of tabsFor(data, file, scope)) {
      if (!tab.scoped && i > 0) continue;
      const html = TAB_PAGES[tab.key](c);
      if (html === "") continue;
      pages.push({ path: tab.path, html });
      for (const p of subPages(c, tab.key))
        pages.push({ path: p.path, html: frame(c, tab.key, p.title, p.description, p.body) });
    }
  });
  return pages;
}

/** One scope's Overview, for a place file built in a test. */
export function renderScope(data: SiteData, file: PlaceFile, scope: Scope): string {
  return renderOverview(makeContext(data, file, scope));
}
