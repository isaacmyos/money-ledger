// The plain-English pages: methods, corrections, glossary, about and data downloads.
// Short on purpose; each links to the full notes in the repository.
import { SPENDING_FUNCTIONS, REVENUE_SOURCES } from "../../schema/types.ts";
import { REPO_URL, REPORT_URL } from "../repo.ts";
import { page } from "../ui/components/frame.ts";
import { pageIntro, prose } from "../ui/components/layout.ts";
import { emptyState } from "../ui/components/notices.ts";
import { date, NOT_APPLICABLE, NOT_COUNTED, NOT_REPORTED } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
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

function methods(data: SiteData): string {
  const body = `${pageIntro({ context: "Methods", title: "How we count", lede: "Where every number comes from, what it includes and what it leaves out, in plain words." })}
${prose(`
<h2 id="sources">Sources</h2>
<ul>
<li><strong>States and cities:</strong> the US Census Bureau's Annual Survey of State and Local Government Finances, fiscal 2012 to 2024. It is the only source that counts every state the same way.</li>
<li><strong>Federal:</strong> the Treasury's Monthly Treasury Statement for receipts and spending, and its Monthly Statement of the Public Debt for debt.</li>
<li><strong>Federal money in the states:</strong> USAspending.gov, the Treasury's database of federal awards.</li>
<li><strong>Population:</strong> Census Bureau estimates for July 1 of the same year as each figure.</li>
</ul>
<p>Every figure has a receipt: tap a number or a source chip to see the table, the lines added up, the date we downloaded the file and its fingerprint (sha256), and a link to the original.</p>

<h2 id="basis">What the totals include</h2>
<p>State and city figures are Census <strong>general revenue</strong> and <strong>general spending</strong>. They cover taxes, aid, fees and spending on public services. They leave out utilities, liquor stores and pension and insurance funds, which some governments run as businesses and others don't. Pension fund investment gains and losses also swing by hundreds of billions a year, which would hide everything else. Where a category falls outside these totals we say <em>${NOT_COUNTED}</em>, never zero.</p>
<p>Federal figures are <strong>net outlays</strong>: spending after money that flows back in, such as Medicare premiums. Receipts are net of refunds. The deficit is receipts minus net outlays; we compute it, Treasury doesn't publish it as a line. Federal debt is <strong>debt held by the public</strong>, which leaves out what the government owes its own trust funds. State and city debt is Census's total debt outstanding. It includes debt of any utilities or transit systems a government runs, even though their spending is outside the general totals: Census doesn't split debt by purpose, so we can't take it out. Debt per resident is therefore not comparable between a city that runs its own power or water utility and one that doesn't, and we don't rank cities by it. Federal debt and Census debt are different measures and are never set side by side.</p>

<h2 id="scope">State government, or state and local</h2>
<p><strong>State government</strong> is the state's own budget, including the aid it sends to local governments, counted under what it pays for (school aid under K–12 schools). <strong>State and local</strong> adds every local government in the state (counties, cities, towns, townships, school districts and special districts, where the state has them), and counts money passed between them once. States split work differently between levels, so state and local is the fairer way to compare states. Census's local figures for 2024 are estimates from a sample of local governments.</p>
<p>City figures are the city government alone; for a consolidated city and county, such as Denver or Nashville, the one government that serves both. Schools, transit and other services run by a separate government are not in them, and comparisons only use services both places run. Where the city runs its own schools, as in Boston or New York City, its page says so.</p>
<p>On the maps, each color holds about a fifth of the states, with the breaks rounded to round numbers, so the ranges differ in width. The list under each map has every state's own figure.</p>

<h2 id="mapping">Categories</h2>
<p>Census reports hundreds of item codes. We add them up into about 30 categories, following Census's own groupings. Some choices to know: Medicaid is in public welfare, as Census classes it. "Sales taxes" means general sales taxes; fuel, tobacco and alcohol taxes are in other taxes. General aid to local governments, such as Minnesota's Local Government Aid, is in other, because it pays for whatever the local government does.</p>
<p id="pass-through">Many states now let partnerships and S corporations choose to pay state income tax for their owners, a way around the federal cap on deducting state and local taxes. Census's survey has one item for corporate income tax and one for individual income tax, and it appears to count these pass-through entity taxes as corporate. So from the year a state's tax began, corporate income tax here is higher, and individual income tax lower, than in the state's own books; each of those records says so, and the corporate income tax row points to the note.</p>
${mappingTable(data)}

<h2 id="missing">Missing, zero and doesn't apply</h2>
<ul>
<li><strong>${NOT_REPORTED}:</strong> the source has no figure for this place and year. We leave a gap, and charts break the line instead of dropping to zero.</li>
<li><strong>None recorded:</strong> the source lists the place but no amount for that item, such as income tax in a state that has none. Lists name these once, as "None recorded in fiscal 2024", rather than showing $0 rows.</li>
<li><strong>${NOT_APPLICABLE}:</strong> the government doesn't do this. For example, Census records fire protection only for local governments, and the District of Columbia has no separate state government.</li>
<li><strong>${NOT_COUNTED}:</strong> the activity may exist, but this measure leaves it out by definition, like utilities under general spending.</li>
</ul>

<h2 id="estimates">Figures Census estimated</h2>
<p>When a government doesn't answer part of Census's annual finance survey, Census fills in those items with its own estimates, so its national totals are complete. An estimate starts from what the government reported before or from similar governments. It isn't what the government reported, and it can miss things: Salt Lake City's 2024 estimate leaves out about $800 million of airport and sewer construction the City's audited report shows.</p>
<p>Census marks each estimated item, and we count them. Every city record says how many of its items Census estimated. When half or more of a record's items or dollars are estimates, the page says so next to its headline, doesn't lead with the change from the year before, and doesn't name what it spent the most on. State figures are Census's own compilation and carry no such marks.</p>

<h2 id="understated">Figures Census is known to understate</h2>
<p>A figure the government did report can still leave things out. We check Census's figures for some cities against the city's own audited annual report. Where Census leaves out a large part of a category, the record says so: the page names the category and the audited figure next to its headline, calls the total Census's count, doesn't lead with the change from the year before, and doesn't name what the city spent the most on. Minneapolis is one: from fiscal 2021 Census counts only construction in its housing and community development spending, $140 million to $198 million a year less than the City's audited community planning and economic development expenses. We keep Census's figures, because the two reports measure things differently and only Census's are comparable across cities.</p>

<h2 id="per-resident">Per resident and inflation</h2>
<p>Per-resident figures divide by the population on July 1 of the same year. When Census hasn't published that year's estimate yet, we don't borrow another year's; the figure waits. For city-counties such as Jacksonville or Nashville, the county's population is used, because the government serves the whole county. Charts and changes are adjusted for inflation with the Consumer Price Index (CPI-U), averaged over each fiscal year's months; totals are each year's actual dollars, and every chart can switch to them.</p>

<h2 id="years">Fiscal years</h2>
<p>A fiscal year is named for the year it ends. Most states' fiscal 2024 ran July 2023 to June 2024; the federal fiscal year runs October to September. Each figure keeps its own year label. Figures from different years are shown side by side, never added together or divided into each other.</p>

<h2 id="revisions">Revisions</h2>
<p>Census sometimes revises a year's figures after publishing them. We use Census's latest release that matches its item-level detail, so categories add up to the totals. Where a later release changed a total, the page says so under the chart for that measure and gives the revised figure. Treasury's monthly figures for the current year can also change in later reports; we update them when Treasury publishes a new one. Notes on earlier years, such as a revision or a change in what Census counts, are listed under the chart they explain, and the years are marked on it.</p>

<h2 id="federal">Federal money in the states</h2>
<p>These figures come from USAspending and cover federal fiscal 2025. Three things to keep in mind:</p>
<ul>
<li>They are <strong>obligations</strong>: commitments recorded in the year, not cash paid out in it.</li>
<li>They are counted by <strong>place of performance</strong>, where the work is done or the program runs, not where residents live.</li>
<li>Money a state passes on to local governments, schools and people appears as going to the state. That <strong>pass-through</strong> isn't visible.</li>
</ul>
<p>Loans count at their federal subsidy cost, which can be small or negative, not their face value. Some benefit payments have no state and are left out of the state figures. We never describe states as "givers" or "takers".</p>

<h2 id="checks">How we check</h2>
<p>Every Census total must equal the source's own published total to the dollar, after converting units, or the data isn't accepted. Category sums are checked against the published lines too, and Treasury's lines must add up to its reported totals to the cent. USAspending grants are cross-checked against the federal aid states report to Census.</p>
`)}`;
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

function downloads(): string {
  const body = `${pageIntro({ context: "Data", title: "Data downloads", lede: "The data behind every page, free to reuse." })}
${prose(`
<ul>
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
