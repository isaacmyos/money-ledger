// The plain-English pages: methods, corrections, glossary, about and data downloads.
// Short on purpose; each links to the full notes in the repository.
import { SPENDING_FUNCTIONS, REVENUE_SOURCES } from "../../schema/types.ts";
import { setting } from "../../shared/setting.ts";
import { REPO_URL, REPORT_URL } from "../repo.ts";
import { page } from "../ui/components/frame.ts";
import { pageIntro, prose } from "../ui/components/layout.ts";
import { emptyState } from "../ui/components/notices.ts";
import { date, MONTHS, NOT_APPLICABLE, NOT_COUNTED, NOT_REPORTED } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { states, type SiteData } from "./data.ts";
import { GAP_REASON_LABELS } from "../../schema/gaps.ts";
import { GLOSSARY, REVENUE_LABELS, SPENDING_LABELS } from "./labels.ts";
import type { RenderedPage } from "./place.ts";

function mappingTable(data: SiteData): string {
  const table = data.mappings.get("census-general");
  if (table === undefined) return "";
  const rows = [
    ...REVENUE_SOURCES.map((k) => ({
      label: REVENUE_LABELS[k].list,
      path: `revenue.bySource.${k}`,
    })),
    ...SPENDING_FUNCTIONS.map((k) => ({
      label: SPENDING_LABELS[k].list,
      path: `spending.byFunction.${k}`,
    })),
  ]
    .map(({ label, path }) => {
      const entry = table[path];
      if (entry === undefined) return "";
      const items =
        entry.items.length > 12
          ? `${entry.items.slice(0, 12).join(", ")} and ${entry.items.length - 12} more`
          : entry.items.join(", ");
      return `<tr><th scope="row">${esc(label)}</th><td>${esc(items)}${entry.note === undefined ? "" : `<br><span class="muted">${esc(entry.note)}</span>`}</td></tr>`;
    })
    .join("");
  return `<div class="chart-table chart-table--text"><table><caption class="sr">How Census items map to our categories</caption><thead><tr><th scope="col">Category</th><th scope="col">Census items</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** When each state's fiscal year starts: one row per start month, the states named. */
function fiscalYearTable(data: SiteData): string {
  const byStart = new Map<number, string[]>();
  for (const s of states(data)) {
    const m = s.place.fiscalYear.startMonth;
    byStart.set(m, [...(byStart.get(m) ?? []), s.place.name]);
  }
  const rows = [...byStart]
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .map(([m, names]) => {
      const end = MONTHS[(m + 10) % 12] ?? "";
      const dc = names.includes("District of Columbia");
      const n = names.length - (dc ? 1 : 0);
      const who =
        names.length > 6
          ? `${n} states${dc ? " and DC" : ""}: all but those below`
          : names.join(", ");
      // The federal year runs October to September too.
      const fed = m === 10 ? "; and the federal government" : "";
      return `<tr><th scope="row">${esc(MONTHS[m - 1] ?? "")} to ${esc(end)}</th><td>${esc(who + fed)}</td></tr>`;
    })
    .join("");
  return `<div class="chart-table chart-table--text ref-table"><table><caption class="sr">When each state's fiscal year runs</caption><thead><tr><th scope="col">Fiscal year runs</th><th scope="col">States</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** The rules a reader needs most, each said in full in a section below. */
const IN_BRIEF = [
  ["Every number links to its source: tap it for the table, the lines and the file.", "sources"],
  [
    "Missing is never shown as zero: it says not reported, doesn't apply or not counted.",
    "missing",
  ],
  [
    "States are compared as state and local governments together; cities as the city government.",
    "scope",
  ],
  ["Per resident uses the population of the same year, on July 1.", "per-resident"],
  ["Charts are after inflation (CPI-U); every chart can switch to actual dollars.", "per-resident"],
  ["Figures from different years or sources sit side by side, never added or divided.", "years"],
] as const;

function methods(data: SiteData): string {
  const gapList = Object.values(GAP_REASON_LABELS)
    .map((l) => `<li>${esc(l)}</li>`)
    .join("");
  const sections: { id: string; title: string; short: string; body: string }[] = [
    {
      id: "sources",
      title: "Sources",
      short: "Sources",
      body: `<div class="chart-table chart-table--text ref-table ref-table--stack"><table><caption class="sr">The sources behind the site's figures</caption><thead><tr><th scope="col">Source</th><th scope="col">What we use it for</th><th scope="col">Years</th><th scope="col">Updates</th></tr></thead><tbody>
<tr><th scope="row"><a href="https://www.census.gov/programs-surveys/gov-finances.html">Census Bureau, Annual Survey of State and Local Government Finances</a></th><td data-label="What we use it for">Revenue, spending and debt of every state, its local governments and the cities. The only source that counts every state the same way.</td><td data-label="Years">Fiscal 2012 to 2024</td><td data-label="Updates">Yearly, about two years after the year ends</td></tr>
<tr><th scope="row"><a href="https://fiscaldata.treasury.gov/">Treasury, Monthly Treasury Statement and Monthly Statement of the Public Debt</a></th><td data-label="What we use it for">Federal receipts, spending and debt held by the public</td><td data-label="Years">Federal fiscal 2015 to this year</td><td data-label="Updates">Monthly</td></tr>
<tr><th scope="row"><a href="https://www.usaspending.gov/">USAspending.gov</a></th><td data-label="What we use it for">Federal money in each state and city</td><td data-label="Years">Federal fiscal 2025</td><td data-label="Updates">Daily at the source; we take one fiscal year</td></tr>
<tr><th scope="row"><a href="https://www.census.gov/programs-surveys/popest.html">Census Bureau, population estimates</a></th><td data-label="What we use it for">Every per-resident figure</td><td data-label="Years">July 1 of each year</td><td data-label="Updates">Yearly</td></tr>
<tr><th scope="row"><a href="https://www.bls.gov/cpi/">Bureau of Labor Statistics, Consumer Price Index (CPI-U)</a></th><td data-label="What we use it for">Adjusting for inflation</td><td data-label="Years">Each month</td><td data-label="Updates">Monthly</td></tr>
<tr><th scope="row"><a href="https://www.census.gov/programs-surveys/apes.html">Census Bureau, Annual Survey of Public Employment and Payroll</a></th><td data-label="What we use it for">Employees and March payroll on the Workforce tab</td><td data-label="Years">2012 to 2025</td><td data-label="Updates">Yearly</td></tr>
<tr><th scope="row"><a href="https://www.census.gov/programs-surveys/aspp.html">Census Bureau, Annual Survey of Public Pensions</a></th><td data-label="What we use it for">Pension systems' assets, members and payments</td><td data-label="Years">2012 to 2025</td><td data-label="Updates">Yearly</td></tr>
<tr><th scope="row"><a href="https://www.fac.gov/">Federal Audit Clearinghouse</a></th><td data-label="What we use it for">Single audits of federal awards, and what auditors found</td><td data-label="Years">The latest audits</td><td data-label="Updates">As audits are filed</td></tr>
<tr><th scope="row">Each government's own records</th><td data-label="What we use it for">Payment records (checkbooks), budget books and payroll files, where a government publishes them</td><td data-label="Years">As published</td><td data-label="Updates">As the government publishes</td></tr>
</tbody></table></div>
<p>Every figure has a receipt: tap a number or a source chip to see the table, the lines added up, the date we downloaded the file and its fingerprint (sha256), and a link to the original. Every file is on <a href="/data/">Data downloads</a>.</p>`,
    },
    {
      id: "basis",
      title: "What the totals include",
      short: "What totals include",
      body: `<p>State and city figures are Census <strong>general revenue</strong> and <strong>general spending</strong>. They cover taxes, aid, fees and spending on public services. They leave out utilities, liquor stores and pension and insurance funds, which some governments run as businesses and others don't. Pension fund investment gains and losses also swing by hundreds of billions a year, which would hide everything else. Where a category falls outside these totals we say <em>${NOT_COUNTED}</em>, never zero.</p>
<p>Federal figures are <strong>net outlays</strong>: spending after money that flows back in, such as Medicare premiums. Receipts are net of refunds. The deficit is receipts minus net outlays; we compute it, Treasury doesn't publish it as a line. Federal debt is <strong>debt held by the public</strong>, which leaves out what the government owes its own trust funds. State and city debt is Census's total debt outstanding. It includes debt of any utilities or transit systems a government runs, even though their spending is outside the general totals: Census doesn't split debt by purpose, so we can't take it out. Debt per resident is therefore not comparable between a city that runs its own power or water utility and one that doesn't, and we don't rank cities by it. Federal debt and Census debt are different measures and are never set side by side.</p>`,
    },
    {
      id: "scope",
      title: "State government, or state and local",
      short: "State, or state and local",
      body: `<p><strong>State government</strong> is the state's own budget, including the aid it sends to local governments, counted under what it pays for (school aid under K–12 schools). <strong>State and local</strong> adds every local government in the state (counties, cities, towns, townships, school districts and special districts, where the state has them), and counts money passed between them once. States split work differently between levels, so state and local is the fairer way to compare states. Census's local figures for 2024 are estimates from a sample of local governments.</p>
<p>City figures are the city government alone; for a consolidated city and county, such as Denver or Nashville, the one government that serves both. Schools, transit and other services run by a separate government are not in them, and comparisons only use services both places run. Where the city runs its own schools, as in Boston or New York City, its page says so.</p>
<p>On the maps, each color holds about a fifth of the states, with the breaks rounded to round numbers, so the ranges differ in width. The list under each map has every state's own figure.</p>`,
    },
    {
      id: "mapping",
      title: "Categories",
      short: "Categories",
      body: `<p>Census reports hundreds of item codes. We add them up into about 30 categories, following Census's own groupings. Some choices to know: Medicaid is in public welfare, as Census classes it. "Sales taxes" means general sales taxes; fuel, tobacco and alcohol taxes are in other taxes. General aid to local governments, such as Minnesota's Local Government Aid, is in other, because it pays for whatever the local government does.</p>
<p id="pass-through">Many states now let partnerships and S corporations choose to pay state income tax for their owners, a way around the federal cap on deducting state and local taxes. Census's survey has one item for corporate income tax and one for individual income tax, and it appears to count these pass-through entity taxes as corporate. So from the year a state's tax began, corporate income tax here is higher, and individual income tax lower, than in the state's own books; each of those records says so, and the corporate income tax row points to the note.</p>
<details class="ref-fold"><summary>Which Census items go in each category</summary>${mappingTable(data)}</details>`,
    },
    {
      id: "missing",
      title: "Missing, zero and doesn't apply",
      short: "Missing, zero, doesn't apply",
      body: `<p>Four different things, never confused with each other, and never shown as $0:</p>
<div class="chart-table chart-table--text ref-table"><table><caption class="sr">How the site shows a figure that isn't there</caption><thead><tr><th scope="col">On the site</th><th scope="col">What it means</th></tr></thead><tbody>
<tr><th scope="row"><span class="fig fig--small fig--missing">${NOT_REPORTED}</span></th><td>The source has no figure for this place and year. We leave a gap, and charts break the line instead of dropping to zero.</td></tr>
<tr><th scope="row"><span class="ref-sample">None recorded in fiscal 2024</span></th><td>The source lists the place but no amount for that item, such as income tax in a state that has none. Lists name these once, rather than showing $0 rows.</td></tr>
<tr><th scope="row"><span class="fig fig--small fig--na">${NOT_APPLICABLE}</span></th><td>The government doesn't do this. For example, Census records fire protection only for local governments, and the District of Columbia has no separate state government.</td></tr>
<tr><th scope="row"><span class="fig fig--small fig--outside">${NOT_COUNTED}</span></th><td>The activity may exist, but this measure leaves it out by definition, like utilities under general spending.</td></tr>
</tbody></table></div>`,
    },
    {
      id: "estimates",
      title: "Figures Census estimated",
      short: "Census estimates",
      body: `<p>When a government doesn't answer part of Census's annual finance survey, Census fills in those items with its own estimates, so its national totals are complete. An estimate starts from what the government reported before or from similar governments. It isn't what the government reported, and it can miss things: Salt Lake City's 2024 estimate leaves out about $800 million of airport and sewer construction the City's audited report shows.</p>
<p>Census marks each estimated item, and we count them. Every city record says how many of its items Census estimated. When half or more of a record's items or dollars are estimates, the page says so next to its headline, doesn't lead with the change from the year before, and doesn't name what it spent the most on. State figures are Census's own compilation and carry no such marks.</p>`,
    },
    {
      id: "understated",
      title: "Figures Census is known to understate",
      short: "Known undercounts",
      body: `<p>A figure the government did report can still leave things out. We check Census's figures for some cities against the city's own audited annual report. Where Census leaves out a large part of a category, the record says so: the page names the category and the audited figure next to its headline, calls the total Census's count, doesn't lead with the change from the year before, and doesn't name what the city spent the most on. Minneapolis is one: from fiscal 2021 Census counts only construction in its housing and community development spending, $140 million to $198 million a year less than the City's audited community planning and economic development expenses. We keep Census's figures, because the two reports measure things differently and only Census's are comparable across cities.</p>`,
    },
    {
      id: "per-resident",
      title: "Per resident and inflation",
      short: "Per resident and inflation",
      body: `<p>Per-resident figures divide by the population on July 1 of the same year. When Census hasn't published that year's estimate yet, we don't borrow another year's; the figure waits. For city-counties such as Jacksonville or Nashville, the county's population is used, because the government serves the whole county. Charts and changes are adjusted for inflation with the Consumer Price Index (CPI-U), averaged over each fiscal year's months; totals are each year's actual dollars, and every chart can switch to them.</p>`,
    },
    {
      id: "years",
      title: "Fiscal years",
      short: "Fiscal years",
      body: `<p>A fiscal year is named for the year it ends: most states' fiscal 2024 ran July 2023 to June 2024. Each figure keeps its own year label. Figures from different years are shown side by side, never added together or divided into each other.</p>
${fiscalYearTable(data)}`,
    },
    {
      id: "revisions",
      title: "Revisions",
      short: "Revisions",
      body: `<p>Census sometimes revises a year's figures after publishing them. We use Census's latest release that matches its item-level detail, so categories add up to the totals. Where a later release changed a total, the page says so under the chart for that measure and gives the revised figure. Treasury's monthly figures for the current year can also change in later reports; we update them when Treasury publishes a new one. Notes on earlier years, such as a revision or a change in what Census counts, are listed under the chart they explain, and the years are marked on it.</p>`,
    },
    {
      id: "federal",
      title: "Federal money in the states",
      short: "Federal money in states",
      body: `<p>These figures come from USAspending and cover federal fiscal 2025. Three things to keep in mind:</p>
<ul>
<li>They are <strong>obligations</strong>: commitments recorded in the year, not cash paid out in it.</li>
<li>They are counted by <strong>place of performance</strong>, where the work is done or the program runs, not where residents live.</li>
<li>Money a state passes on to local governments, schools and people appears as going to the state. That <strong>pass-through</strong> isn't visible.</li>
</ul>
<p>Loans count at their federal subsidy cost, which can be small or negative, not their face value. Some benefit payments have no state and are left out of the state figures. We never describe states as "givers" or "takers".</p>`,
    },
    {
      id: "checkbooks",
      title: "Payments (checkbooks)",
      short: "Payments",
      body: `<p>Where a government publishes its payment records, its Payees tab totals them by agency, payee, category and month, for each fiscal year.</p>
<ul>
<li><strong>Not total spending.</strong> Payroll isn't in a checkbook, some money moved between a government's own accounts appears twice, and bulk payments such as Medicaid claims have no single payee. So a checkbook total is never shown as what a government spent.</li>
<li><strong>People are never named.</strong> Payments to individuals, and names a government withheld, are counted together as "payments to individuals", with no names. Some businesses named for a person are counted there too; the tab says so.</li>
<li><strong>Checked before publishing.</strong> Agencies, categories, payees and months must each add up to the year's total, and the total must match the source's own total. It is also compared with Census and with the government's audited annual report, where the expected gap is written down.</li>
</ul>`,
    },
    {
      id: "budgets",
      title: "Budgets",
      short: "Budgets",
      body: `<p>A Budget tab shows what a government proposed and what it adopted for a fiscal year, read from its own budget books, each figure with the page it came from.</p>
<ul>
<li><strong>Plans, not spending.</strong> Budget figures are never added to or divided by the Census figures on the other tabs.</li>
<li><strong>Stages.</strong> "Proposed" is the executive's budget before the legislature or council acts; "adopted" is what it passed. A figure comes only from a column that names its stage, never from actuals, estimates or projections.</li>
<li><strong>Restated years.</strong> When a year's own adopted book can't be read, we use that year as the next book restates it, and say so.</li>
</ul>`,
    },
    {
      id: "workforce",
      title: "Workforce and pay",
      short: "Workforce and pay",
      body: `<p>Every state and city has Census's survey of public employment: employees and their pay for one month, March, counted the same way everywhere, so places can be compared. Payroll is March's, not a year's, and isn't multiplied by twelve. It doesn't include benefits.</p>
<p>Where a government publishes its own payroll file, its Workforce tab will add what only that file has: employees by agency and job title, salaries and years of service. These pages show counts and totals only; groups of fewer than three people are folded into "Other", so no one can be singled out.</p>`,
    },
    {
      id: "gaps",
      title: "Why data is missing",
      short: "Why data is missing",
      body: `<p>When a place has no payments, budget or payroll on the site, its tab says why, in one of these words, with a link to the government's own page:</p>
<ul>${gapList}</ul>
<p>We read each site's rules for automated tools, identify ourselves, and never sign in, accept terms or fill in forms to get data.</p>`,
    },
    {
      id: "ask",
      title: "Ask AI",
      short: "Ask AI",
      body: `<p>Ask AI answers questions from the same data as these pages. The model chooses which figures to look up; code computes them. Before an answer is shown, code checks that every number in it is one the lookups returned (allowing rounding) and keeps only links to pages it used. An answer that fails the check is rewritten once; if it fails again, you see the looked-up figures themselves instead.</p>`,
    },
    {
      id: "checks",
      title: "How we check",
      short: "How we check",
      body: `<p>Every Census total must equal the source's own published total to the dollar, after converting units, or the data isn't accepted. Category sums are checked against the published lines too, and Treasury's lines must add up to its reported totals to the cent. USAspending grants are cross-checked against the federal aid states report to Census.</p>`,
    },
  ];
  const toc = sections.map((x) => `<li><a href="#${x.id}">${esc(x.short)}</a></li>`).join("");
  const brief = `<section class="ref-brief" aria-labelledby="brief-title"><h2 id="brief-title">In brief</h2><ul>${IN_BRIEF.map(([line, id]) => `<li>${esc(line)} <a href="#${id}"><span aria-hidden="true">→</span><span class="sr">More on this</span></a></li>`).join("")}</ul></section>`;
  const content = sections
    .map(
      (x) =>
        `<h2 id="${x.id}">${esc(x.title)}<a class="ref-anchor" href="#${x.id}"><span aria-hidden="true">#</span><span class="sr">Link to this section</span></a></h2>\n${x.body}`,
    )
    .join("\n\n");
  const body = `${pageIntro({ context: "Methods", title: "How we count", lede: "Where every number comes from, what it includes and what it leaves out, in plain words." })}
<details class="ref-toc-m"><summary>On this page</summary><ul>${toc}</ul></details>
<div class="ref">
<nav class="ref-toc" aria-label="On this page"><p class="ref-toc-title">On this page</p><ul>${toc}</ul></nav>
<div class="ref-body">${brief}${prose(content)}</div>
</div>`;
  return page({
    title: "How we count",
    description:
      "Sources, definitions, categories, missing data, revisions and the caveats for federal money in the states.",
    body,
    current: "about",
  });
}

function corrections(data: SiteData): string {
  const body = `${pageIntro({ context: "Corrections", title: "Corrections and updates", lede: "When we get something wrong, we fix it and say so here." })}
${emptyState({ title: "No corrections yet", body: "Corrections will be logged here from launch, each with its date, what changed and why. Fixes made in review before launch are in the project's review log.", action: { href: `${REPO_URL}/tree/main/docs/review`, label: "Read the review log" }, level: 2 })}
${prose(`
<h2 id="updates">Data updates</h2>
<p>The data was last refreshed on ${esc(date(data.updated))}. Census publishes state and local finances about two years after each fiscal year; the Treasury reports federal figures every month.</p>
<h2 id="revisions">Revisions by the source</h2>
<p>When Census or the Treasury revises a figure, it isn't our correction, but we still say so: the record carries a note, and <a href="/methods/#revisions">How we count</a> explains which release we use.</p>
<h2 id="report">Report a problem</h2>
<p>If a number looks wrong, tap it to see its source, and check the source's own figure. If they differ, please tell us which page and which number, and link the source's figure if you can: <a href="${REPORT_URL}">report it on the public issue list</a>. Anyone can read the reports and our replies there.</p>
`)}`;
  return page({
    title: "Corrections",
    description: "Corrections and data updates, listed publicly.",
    body,
    current: "about",
  });
}

function glossary(): string {
  const items = Object.entries(GLOSSARY)
    .sort(([, a], [, b]) => a.term.localeCompare(b.term))
    .map(
      ([id, g]) =>
        `<h2 id="${esc(id)}">${esc(g.term.charAt(0).toUpperCase() + g.term.slice(1))}</h2><p>${esc(g.definition)}</p>`,
    )
    .join("");
  const body = `${pageIntro({ context: "Glossary", title: "Words we use", lede: "Short definitions of the budget terms on this site." })}${prose(items)}`;
  return page({
    title: "Glossary",
    description: "Plain definitions of the budget terms used on the site.",
    body,
    current: "about",
  });
}

function about(): string {
  const body = `${pageIntro({ context: "About", title: "About this site", lede: "A nonpartisan record of how governments raise and spend public money." })}
${prose(`
<p>We show what governments reported and what official sources published. We don't grade spending as good or bad, total up our own "waste" or "savings", or take sides.</p>
<p>Every number links to its source. Comparisons are per resident, for the same year and the same governments, and only count services both places run.</p>
<p>The site is <a href="${REPO_URL}">open source</a>. <a href="/methods/">How we count</a> explains the sources and choices; <a href="/corrections/">Corrections</a> lists every fix.</p>
<h2 id="contact">Report a problem or get in touch</h2>
<p>Found a wrong number, a broken page or something unclear? <a href="${REPORT_URL}">Open an issue on the public issue list</a> with the page and, for a number, the source you compared it with. We reply there, and corrections are listed on <a href="/corrections/">Corrections</a>.</p>
`)}`;
  return page({
    title: "About",
    description: "What this site is and the principles it follows.",
    body,
    current: "about",
  });
}

/**
 * Whether the Data downloads page links the bulk data release (docs/export.md). Off until the
 * first `data-<date>` release exists on GitHub; then flip this one line.
 */
const PUBLISH_BULK_DATA = setting(false);

/** The bulk data section: every table in one download, its licenses, and where to start. */
const BULK_DATA = `<h2 id="bulk">Everything in one download</h2>
<p>Every table behind the site, one row per figure with its source and license, for research and AI projects: Parquet and CSV files, a DuckDB database, and plain-English facts with citations (facts.jsonl). <a href="${REPO_URL}/releases/latest">Download the latest bulk data release</a>.</p>
<p>Read its datasheet first: it lists the tables and the misuse rules (never add across datasets, scopes or years; contract values and capital plans aren't spending; missing means not published, never zero). The compilation is under CC BY 4.0; rows from sources with their own license keep it, and a commercial-safe download leaves out the rows under noncommercial or no-derivatives terms.</p>`;

function downloads(): string {
  const body = `${pageIntro({ context: "Data", title: "Data downloads", lede: "The data behind every page, free to reuse." })}
${prose(`
${PUBLISH_BULK_DATA ? BULK_DATA : ""}<ul>
<li><a href="/data/index.json">Every place, with spending per resident</a> (JSON)</li>
<li><a href="/compare/data.json">Spending by function per state, the last three years</a> (JSON)</li>
</ul>
<p>The full place files, sources and mapping tables are in the <a href="${REPO_URL}/tree/main/data">project's repository</a>, with the scripts that rebuild them from the official files. Census, Treasury and USAspending data are public domain US government works.</p>
`)}`;
  return page({ title: "Data downloads", description: "Download the data behind the site.", body });
}

export function renderInfoPages(data: SiteData): RenderedPage[] {
  return [
    { path: "methods", html: methods(data) },
    { path: "corrections", html: corrections(data) },
    { path: "glossary", html: glossary() },
    { path: "about", html: about() },
    { path: "data", html: downloads() },
  ];
}
