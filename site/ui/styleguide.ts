// The living style guide, built to /styleguide. It shows every token (read straight from
// tokens.css, so it can't drift) and every component in every state. All figures are
// illustrative and every place is fictional, so nothing here can be mistaken for real data.
import { readFileSync } from "node:fs";
import type { Amount, Source, SourceRef } from "../../schema/types.ts";
import type { Part } from "./categories.ts";
import {
  change,
  compare,
  fiscalYear,
  money,
  percent,
  show,
  showPerPerson,
  surfaceText,
} from "./format.ts";
import { esc } from "./html.ts";
import { icon } from "./icons.ts";
import { answerHeader } from "./components/answer-header.ts";
import { categoryList } from "./components/category-list.ts";
import { comparisonBar } from "./components/comparison-bar.ts";
import { drawer, drawerLink } from "./components/drawer.ts";
import { page } from "./components/frame.ts";
import { glossaryTerm } from "./components/glossary.ts";
import { goDeeper } from "./components/go-deeper.ts";
import {
  areaCard,
  areaGrid,
  barRows,
  card as kcard,
  eyebrow,
  gapList,
  grid,
  histogram,
  jump,
  kpis,
  linkCard,
  mixBar,
  note,
  nstats,
  pageHead,
  segButtons,
  segLinks,
  sparkline,
} from "./components/kit.ts";
import { figure } from "./figure.ts";
import { US_MAP_PLACES, usMap, type MapValue } from "./components/map.ts";
import {
  emptyState,
  errorState,
  loading,
  missingData,
  notApplicable,
} from "./components/notices.ts";
import { perHundredBar } from "./components/per-hundred.ts";
import { receiptChip } from "./components/receipt.ts";
import { sortTable } from "./components/sort-table.ts";
import { dataStamp } from "./components/stamp.ts";
import { statCard } from "./components/stat-card.ts";
import { trendChart, type TrendPoint } from "./components/trend-chart.ts";

const JULY = { startMonth: 7, endMonth: 6 };
const OCTOBER = { startMonth: 10, endMonth: 9 };
const STATE = "Example State";
const LONG_NAME = "Port Example-upon-Riverside Consolidated Metropolitan Government (balance)";
const POPULATION = 5_704_000;

const v = (amount: number): Amount => ({ kind: "value", amount });
const NR: Amount = { kind: "not_reported" };
const NA: Amount = { kind: "not_applicable" };
const OB: Amount = { kind: "outside_basis" };

const SOURCE: Source = {
  id: "census-sample",
  name: "US Census Bureau, Annual Survey of State Government Finances",
  dataset: "State government finances, table 1 (illustrative)",
  url: "https://www.census.gov/programs-surveys/state.html",
  coversYear: 2024,
  retrieved: "2026-12-11",
  sha256: "3f9ac21b7e5d4a08c6f1e92b3d7a5c40e8b1f6d29a7c3e05b4d8f1a6c2e9b7d3",
  terms: "Public domain (US government work)",
};

const REF: SourceRef = {
  sourceId: SOURCE.id,
  items: ["E01", "E03", "E12"],
  note: "Sample receipt for the style guide.",
};

const SPENDING: Part[] = [
  { label: "Public welfare, including Medicaid", amount: v(21_420_000_000) },
  { label: "K–12 schools", amount: v(12_130_000_000) },
  { label: "Colleges and universities", amount: v(6_240_000_000) },
  { label: "Highways and roads", amount: v(3_910_000_000) },
  { label: "Health", amount: v(2_820_000_000) },
  { label: "Government administration", amount: v(1_640_000_000) },
  { label: "Prisons and corrections", amount: v(1_410_000_000) },
  { label: "Police", amount: v(912_000_000) },
  { label: "Natural resources", amount: v(804_000_000) },
  { label: "Interest on debt", amount: v(702_000_000) },
  { label: "Parks and recreation", amount: v(388_000_000) },
  { label: "Housing and community development", amount: v(301_000_000) },
  { label: "Transit", amount: NR },
  { label: "Utilities", amount: OB },
  { label: "Other", amount: v(2_210_000_000), catchAll: true },
];

const TOTAL = 54_887_000_000;
const LAST_YEAR = 53_210_000_000;

/** Fifteen years ending exactly at `last`, so a chart agrees with the figures beside it. */
function series(last: number, growth: number, gaps: readonly number[] = []): TrendPoint[] {
  const points: TrendPoint[] = [];
  let amount = last;
  for (let year = 2024; year >= 2010; year--) {
    points.unshift({ year, amount: gaps.includes(year) ? NR : v(Math.round(amount)) });
    // A fixed wobble so the line looks like data without randomness between builds.
    amount /= 1 + growth + ((year * 7) % 5) / 400 - 0.005;
  }
  return points;
}

/** Sample values for the map: a fixed spread over five groups, with three places having no data. */
function sampleMap(): Record<string, MapValue> {
  const noData = new Set(["WY", "SD", "DC"]);
  const values: Record<string, MapValue> = {};
  for (const place of US_MAP_PLACES) {
    const n = Number(place.fips);
    const bucket = noData.has(place.abbr) ? null : (n * 7 + (n >> 2)) % 5;
    const dollars = 3_000 + (bucket ?? 0) * 2_000 + ((n * 37) % 1_900);
    values[place.fips] = {
      bucket,
      label: bucket === null ? "no data in this sample" : `${money(dollars)} per resident`,
      href: "#map",
    };
  }
  return values;
}

/** Pulls `--name: value;` pairs out of tokens.css, so the guide always shows the real tokens. */
function sampleSortTable(): string {
  const places: [string, number, number][] = [
    ["Example State", 24, 9],
    ["Sampleton", 7, 7],
    ["Port Example", 0, 0],
    ["Lakeview County", 15, 3],
  ];
  return sortTable({
    id: "sg-sort",
    caption: "Illustrative counts for fictional places",
    columns: [
      { label: "Place" },
      { label: "Items", numeric: true },
      { label: "Of which flagged", numeric: true },
    ],
    rows: places.map(([name, items, flagged]) => ({
      name,
      cells: [`<a href="#tables">${esc(name)}</a>`, String(items), String(flagged)],
      values: { items, flagged },
    })),
    sorts: [
      { id: "name", label: "Name" },
      { id: "items", label: "Items" },
      { id: "flagged", label: "Flagged" },
    ],
  });
}

function readTokens(): Map<string, string> {
  const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
  const tokens = new Map<string, string>();
  for (const match of root.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) {
    tokens.set(match[1] ?? "", (match[2] ?? "").replace(/\s+/g, " ").trim());
  }
  return tokens;
}

function section(id: string, title: string, intro: string, body: string): string {
  return `<section class="sg-section" id="${id}" aria-labelledby="${id}-h">
<header class="sg-section-head"><h2 class="sg-h2" id="${id}-h">${esc(title)}</h2><p class="sg-intro">${esc(intro)}</p></header>
${body}
</section>`;
}

function example(label: string, body: string, wide = false): string {
  return `<div class="sg-example${wide ? " sg-example--wide" : ""}"><p class="sg-label">${esc(label)}</p>${body}</div>`;
}

const COLOR_GROUPS: readonly [string, readonly string[]][] = [
  ["Neutrals", ["bg", "surface", "surface-raised", "ink", "ink-2", "line", "line-strong", "grid"]],
  [
    "Accent and attention",
    ["accent", "accent-wash", "accent-ink", "attention", "attention-wash", "bar-neutral"],
  ],
  ["Of every $100", ["seg-1", "seg-2", "seg-3", "seg-4", "seg-5", "seg-6", "seg-rest"]],
];

function colors(tokens: Map<string, string>): string {
  return COLOR_GROUPS.map(([group, names]) => {
    const items = names
      .map((name) => {
        const value = tokens.get(name) ?? "";
        const pair = /light-dark\(([^,]+),\s*([^)]+)\)/.exec(value);
        const values =
          pair === null
            ? esc(value)
            : `<span>Light ${esc(pair[1] ?? "")}</span><span>Dark ${esc(pair[2] ?? "")}</span>`;
        return `<li class="sg-color"><span class="sg-chip sg-c-${name}" aria-hidden="true"></span><span class="sg-token">--${esc(name)}</span><span class="sg-values">${values}</span></li>`;
      })
      .join("");
    return `<h3 class="sg-h3">${esc(group)}</h3><ul class="sg-colors">${items}</ul>`;
  }).join("");
}

function typeScale(tokens: Map<string, string>): string {
  const sizes = [56, 40, 28, 20, 16, 14, 12];
  const rows = sizes
    .map((size) => {
      const sample =
        size >= 40
          ? "$12.8B"
          : size >= 20
            ? "Where the money goes"
            : "Spending per resident, fiscal 2024";
      return `<li class="sg-type"><span class="sg-token">--text-${size} · ${size}/${Math.round(parseFloat(tokens.get(`leading-${size}`) ?? "0") * 16)}</span><span class="sg-type-sample sg-t-${size}">${esc(sample)}</span></li>`;
    })
    .join("");
  return `<ul class="sg-types">${rows}</ul>`;
}

function spaceScale(tokens: Map<string, string>): string {
  const rows = [4, 8, 12, 16, 24, 32, 48, 64, 96]
    .map(
      (n) =>
        `<li class="sg-space"><span class="sg-token">--space-${n}</span><svg width="${n}" height="16" aria-hidden="true"><rect class="sg-space-bar" width="${n}" height="16" rx="2"/></svg><span class="sg-values">${esc(tokens.get(`space-${n}`) ?? "")}</span></li>`,
    )
    .join("");
  return `<ul class="sg-spaces">${rows}</ul>`;
}

function otherTokens(tokens: Map<string, string>): string {
  const names = [
    "radius-4",
    "radius-8",
    "radius-12",
    "radius-20",
    "radius-full",
    "tap",
    "measure",
    "page-max",
    "duration-fast",
    "duration",
    "duration-slow",
    "ease-out",
    "ease-in-out",
  ];
  const rows = names
    .map(
      (n) =>
        `<tr><th scope="row"><span class="sg-token">--${n}</span></th><td>${esc(tokens.get(n) ?? "")}</td></tr>`,
    )
    .join("");
  return `<div class="chart-table sg-table"><table><thead><tr><th scope="col">Token</th><th scope="col">Value</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="block-note">${icon("info", "icon")}<span>All durations become 0 when the device asks for reduced motion.</span></p>`;
}

function formatting(): string {
  const rows: [string, string, string][] = [
    [
      "Money",
      "12,834,221,004",
      `${money(12_834_221_004)} · exact on tap: ${money(12_834_221_004, { style: "exact" })}`,
    ],
    ["Money under $1 million", "999,950", money(999_950)],
    ["Rounds into the next unit", "999,960,000", money(999_960_000)],
    ["Huge", "6,750,000,000,000", money(6_750_000_000_000)],
    ["Negative", "−1,200,000,000", money(-1_200_000_000)],
    ["Per person, tiny", "0.42", money(0.42)],
    ["Below a cent", "0.004", money(0.004)],
    ["In a sentence", "12,834,221,004", money(12_834_221_004, { words: true })],
    ["Share", "0.031", percent(0.031)],
    ["Tiny share", "0.0004", percent(0.0004)],
    ["Almost all", "0.996", percent(0.996)],
    ["Change", "0.031", change(0.031)],
    ["Change, down", "−0.024", change(-0.024)],
    ["Comparison", "103.1 vs 100", compare(103.1, 100, "fiscal 2023")?.text ?? ""],
    ["Fiscal year", "2024, July start", fiscalYear(2024, JULY, "long")],
    ["Federal fiscal year", "2024, October start", fiscalYear(2024, OCTOBER, "long")],
    ["Not reported", "{ kind: not_reported }", surfaceText(show(NR))],
    ["Doesn't apply", "{ kind: not_applicable }", surfaceText(show(NA))],
    ["Not counted in this measure", "{ kind: outside_basis }", surfaceText(show(OB))],
  ];
  const body = rows
    .map(
      ([what, input, output]) =>
        `<tr><th scope="row">${esc(what)}</th><td class="sg-mono">${esc(input)}</td><td>${esc(output)}</td></tr>`,
    )
    .join("");
  return `<div class="chart-table sg-table"><table><thead><tr><th scope="col">Case</th><th scope="col">Input</th><th scope="col">Shown</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

/** Every redesign component (components/kit.ts) in its states: default, pressed or current,
 *  missing, not applicable, outside the measure, and the quiet and linked variants. */
function kitSection(receipt: string): string {
  const rec = receipt;
  const NA: Amount = { kind: "not_applicable" };
  const OUT: Amount = { kind: "outside_basis" };
  const tiles = kpis("Illustrative key figures, fiscal 2024", [
    {
      display: show(v(10_477)),
      label: "Spent per resident",
      exactLabel: "Spending per resident, fiscal 2024",
      change: compare(10_477, 10_045, "fiscal 2023", "per resident"),
      accent: true,
    },
    { display: show(v(63_000_000_000)), label: "Took in", exactLabel: "Revenue, fiscal 2024" },
    {
      display: show(NR),
      label: "Debt outstanding",
      exactLabel: "Debt, end of fiscal 2024",
      whyHref: "/methods/#missing",
      sub: "Census has no debt figure for this year",
    },
    { display: show(NA), label: "Liquor store employees", exactLabel: "Liquor stores" },
  ]);
  const rows = barRows([
    {
      name: "Public welfare, including Medicaid",
      small: "$24.3B total · ▲ 6% vs fiscal 2023",
      display: show(v(4_192)),
      exactLabel: "Public welfare per resident",
      receipt: undefined,
      bar: 1,
      perPerson: 4192.3,
    },
    {
      name: "K–12 schools",
      small: "$12.9B total",
      display: show(v(2_224)),
      exactLabel: "K–12 per resident",
      bar: 0.53,
      mark: 0.4,
    },
    {
      name: "Highways and roads (a decrease, quiet)",
      small: "▼ 3% vs fiscal 2023",
      display: show(v(612)),
      exactLabel: "Highways per resident",
      bar: 0.15,
      quiet: true,
    },
    {
      name: "A row that links",
      href: "#kit",
      display: show(v(301)),
      exactLabel: "Linked row",
      bar: 0.07,
    },
    { name: "Police (not reported)", display: show(NR), exactLabel: "Police", bar: null },
    { name: "Schools (doesn't apply)", display: show(NA), exactLabel: "Schools", bar: null },
    {
      name: "Water utility (outside the measure)",
      display: show(OUT),
      exactLabel: "Water",
      bar: null,
    },
  ]);
  const seg = segButtons("Show the chart in", [
    { value: "actual", label: "Dollars", pressed: false },
    { value: "adjusted", label: "After inflation", pressed: false },
    { value: "per-person", label: "Per person", pressed: true },
  ]);
  const links = segLinks("Which governments", [
    { label: "State government", href: "#kit", current: true },
    { label: "State and local", href: "#kit", current: false },
  ]);
  const months = [
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
  ];
  const hist = histogram(
    "sg-hist",
    "Paid by month, fiscal 2026",
    months.map((m, i) => {
      const amount = i === 4 ? null : 4_000_000_000 + ((i * 7919) % 11) * 180_000_000;
      return { label: m, amount, text: amount === null ? "Not reported" : money(amount) };
    }),
    "The months add up to the year's total. November is missing in this sample, so it has no bar.",
  );
  return `<div class="sg-stack">
${example("Page head with the as-of pill and a link control", pageHead({ above: dataStamp({ through: "fiscal 2024", updated: "2026-12-11", href: "/corrections/" }), title: "Where it goes", sub: "Fiscal 2024 spending by category, for Example State's state government.", control: links }), true)}
${example("Eyebrow", eyebrow("State government spending · fiscal 2024 (July 2023 – June 2024)"))}
${example("Segmented control, buttons (pressed: Per person)", seg)}
${example("Segmented control, links (current: State government)", links)}
${example("KPI row: value with change, plain, missing, doesn't apply", tiles, true)}
${example("Card with a head control, bar rows and a footer", kcard({ id: "sg-card", title: "Where it goes", cap: "Fiscal 2024 spending by category, divided by everyone who lives here.", control: seg, body: rows, foot: `${rec}<a href="#kit">Every category →</a>` }), true)}
${example("Link cards", grid(3, linkCard({ href: "#kit", eyebrow: "Federal money", big: "$24.8B", text: "obligated for work here in federal fiscal 2025" }), linkCard({ href: "#kit", eyebrow: "What auditors found", big: "25 findings", text: "in the fiscal 2025 single audit, 13 of them repeats" }), linkCard({ href: "#kit", eyebrow: "Go deeper", big: "Example Money Ledger", text: "Payments, payees and more on a sister site", external: true })), true)}
${example("Area cards (hover and focus invert)", areaGrid([areaCard({ href: "#kit", name: "Example City", sub: "$2,529 per resident · fiscal 2023", bar: 0.8, badge: "12" }), areaCard({ href: "#kit", name: "Long Name Township of the Example Valley", sub: "$1,104 per resident · fiscal 2023 (Census estimate)", bar: 0.35 }), areaCard({ href: "#kit", name: "No figure yet", sub: "Not reported", bar: null })]), true)}
${example("Note", note("<ul><li>Who was paid: Census counts spending, not payments.</li><li>Whether spending was proper: that's the auditors' job.</li></ul>", "What these numbers can't show"))}
${example(
  "Coverage list: every badge",
  gapList([
    { status: "included", title: "Census finances", body: "<p>Fiscal 2012 to 2024.</p>" },
    {
      status: "coming",
      title: "State checkbook",
      body: "<p>The pipeline covers this state; files arrive soon.</p>",
    },
    {
      status: "not_available",
      title: "Workforce",
      body: "<p>Census doesn't publish it for this government.</p>",
    },
    {
      status: "found",
      title: "Checkbook online",
      body: "<p>Searchable payments, updated monthly.</p>",
    },
    { status: "not_found", title: "Budget as data", body: "<p>Only PDF books were found.</p>" },
  ]),
  true,
)}
${example(
  "Jump chips",
  jump([
    { label: "Grants by program", href: "#kit" },
    { label: "Award types", href: "#kit" },
    { label: "Notes", href: "#kit" },
  ]),
)}
${example("Sparkline (the values sit in the cells beside it)", `<p>${sparkline([1, 1.2, 1.15, 1.4, null, 1.6, 1.9])}</p>`)}
${example(
  "Mix bar",
  mixBar(
    [
      { label: "Full-time", value: "71,366", amount: 71_366 },
      { label: "Part-time", value: "33,083", amount: 33_083 },
    ],
    "71,366 full-time and 33,083 part-time employees",
  ),
)}
${example("Histogram with its table", hist, true)}
${example(
  "Big stats",
  nstats([
    {
      value: figure({ display: show(v(104_449), "count"), label: "Employees", size: "large" }),
      label: "Employees",
    },
    {
      value: figure({ display: show(v(84_464), "count"), label: "FTE", size: "large" }),
      label: "Full-time equivalent",
    },
    {
      value: figure({ display: show(v(512_063_143)), label: "March payroll", size: "large" }),
      label: "March payroll, one month",
    },
    {
      value: figure({ display: show(NR), label: "Per 1,000", size: "large" }),
      label: "Per 1,000 residents",
    },
  ]),
  true,
)}
</div>`;
}

export function renderStyleguide(): string {
  const tokens = readTokens();
  const stamp = dataStamp({ through: "fiscal 2024", updated: "2026-12-11", href: "/corrections/" });
  const perResident = showPerPerson(v(TOTAL), POPULATION);
  const sentence = `${STATE}'s government spent ${money(TOTAL, { words: true })} in ${fiscalYear(2024, JULY)}.`;
  const firstScreen = `<div class="sg-frame">
${answerHeader({ context: `${STATE} · State government`, sentence, display: perResident, label: "Spending per resident, fiscal 2024", unit: "per resident", comparison: compare(TOTAL / POPULATION, LAST_YEAR / 5_690_000, "fiscal 2023"), stamp, level: 2 })}
${trendChart({ id: "sg-first-trend", title: "Spending over time", description: "Total spending each fiscal year, after inflation, in 2024 dollars.", points: series(TOTAL, 0.03), valueLabel: "Spending" })}
</div>`;

  const receipt = receiptChip({
    source: SOURCE,
    ref: REF,
    field: "Total spending, fiscal 2024",
    short: "Census, 2024",
  });
  const card = (n: 1 | 2 | 3) =>
    statCard({
      title: "Spending",
      figures: [
        {
          label: "Total, fiscal 2024",
          display: show(v(TOTAL)),
          comparison: compare(TOTAL, LAST_YEAR, "fiscal 2023"),
        },
        {
          label: "Per resident",
          display: perResident,
          comparison: compare(TOTAL / POPULATION, 9_100, "the median state"),
        },
        {
          label: "From federal aid",
          display: show(v(0.312), "percent"),
          comparison: { text: "About the same as fiscal 2023", direction: "same" as const },
        },
      ].slice(0, n),
      receipt,
    });

  const drawerDemo = `${drawerLink({ target: "sg-drawer", content: `How we count spending${icon("chevron", "icon")}`, className: "sg-button" })}
${drawer({ id: "sg-drawer", title: "How we count spending", description: "Illustrative drawer content", body: `<div class="sg-prose"><p>We use the Census Bureau's definition of general spending, so every state is counted the same way. It leaves out utilities, liquor stores and pension funds, which some states run as businesses.</p><p>Details like this open in a drawer, so the page itself stays short.</p></div>` })}`;

  const body = `<header class="sg-hero">
<p class="answer-context">Design system</p>
<h1 class="sg-h1">Style guide</h1>
<p class="sg-lede">The tokens and components every page is built from, in every state they can be in.</p>
<p class="sg-sample">${icon("info", "icon")}<span><strong>Sample values.</strong> Every number on this page is illustrative and every place is fictional. None of it is real data.</span></p>
<nav class="sg-toc" aria-label="On this page"><ul>
<li><a href="#kit">Redesign kit</a></li><li><a href="#first-screen">First screen</a></li><li><a href="#color">Color</a></li><li><a href="#type">Type</a></li><li><a href="#space">Space and motion</a></li><li><a href="#numbers">Numbers</a></li><li><a href="#cards">Stat cards</a></li><li><a href="#charts">Charts</a></li><li><a href="#map">Map</a></li><li><a href="#lists">Lists</a></li><li><a href="#tables">Sort table</a></li><li><a href="#states">States</a></li><li><a href="#detail">Detail</a></li>
</ul></nav>
</header>

${section("kit", "Redesign kit", "The Minnesota sites' components, restated for this site's rules: cards with a head control, the sliding segmented control, KPI tiles, bar rows, link and area cards, notes, the coverage list, jump chips and small marks. Each shows its missing, not-applicable and outside-the-measure states.", kitSection(receipt))}

${section("first-screen", "First screen", "One sentence, one big number, one chart. Everything else waits below the fold or in a drawer.", example("Illustrative · answer header and trend chart", firstScreen, true))}

${section("color", "Color", "Zinc neutrals and one money-green accent, shared with the Minnesota and Minneapolis sites. Green, because red and blue read as party colors; a darker green carries accent text under 24px. Orange is kept for errors and unmet criteria, and always comes with an icon and words. Each swatch shows the current theme; switch themes with the buttons in the header.", colors(tokens))}

${section("type", "Type", "Inter for text and Inter Tight for titles and figures, served from this site. A fixed scale on a 4px rhythm. Every figure uses tabular numbers so columns line up and nothing shifts as values change.", typeScale(tokens))}

${section("space", "Space, shape and motion", "An 8-point grid. Tap targets are at least 44px. Motion is short, and switches off for reduced motion.", `${spaceScale(tokens)}${otherTokens(tokens)}`)}

${section("numbers", "Numbers", "One formatter decides every figure. Rounded on the surface, exact on tap. Missing is never zero.", formatting())}

${section(
  "cards",
  "Stat cards",
  "At most three numbers per card, each with one comparison. Tap a dotted number for its exact value. Tap the chip for its source.",
  `<div class="cards">
${example("Illustrative · one figure", card(1))}
${example("Illustrative · two figures", card(2))}
${example("Illustrative · three figures", card(3))}
${example(
  "Illustrative · not reported",
  statCard({
    title: "Police",
    figures: [
      { label: "Total, fiscal 2024", display: show(NR) },
      { label: "Per resident", display: showPerPerson(NR, POPULATION) },
    ],
    whyHref: "/methods/#missing",
  }),
)}
${example(
  "Illustrative · not counted in this measure",
  statCard({
    title: "Utilities",
    figures: [{ label: "General spending, fiscal 2024", display: show(OB) }],
    whyHref: "/methods/#basis",
  }),
)}
${example("Illustrative · doesn't apply", statCard({ title: "Schools", figures: [], note: notApplicable({ title: "This city doesn't run its own schools", body: "Schools here are run by Example City Public Schools, a separate government with its own budget.", level: 4 }) }))}
${example(
  "Illustrative · huge and tiny",
  statCard({
    title: "Federal government",
    figures: [
      {
        label: "Spending, fiscal 2024",
        display: show(v(6_752_000_000_000)),
        comparison: compare(6_752, 6_134, "fiscal 2023"),
      },
      { label: "Interest earned per resident", display: show(v(0.42)) },
    ],
  }),
)}
</div>`,
)}

${section(
  "charts",
  "Charts",
  "Hand-drawn SVG on exact, zero-based scales. Each has the same numbers as a table. Hover, or focus and use the arrow keys, to read a year.",
  `<div class="sg-stack">
${example("Illustrative · of every $100", perHundredBar({ title: `Of every $100 ${STATE} spends`, description: "Fiscal 2024. Six biggest categories, then everything else.", parts: SPENDING }), true)}
${example("Illustrative · missing years break the line", trendChart({ id: "sg-trend-gaps", title: "Debt outstanding", description: "End of each fiscal year.", points: series(16_240_000_000, 0.04, [2019, 2020]), valueLabel: "Debt" }), true)}
${example("Illustrative · huge values", trendChart({ id: "sg-trend-huge", title: "Federal spending", points: series(6_752_000_000_000, 0.05), valueLabel: "Spending", yearLabel: (y) => `Fiscal ${y}` }), true)}
${example(
  "Illustrative · comparison with a long name and a missing value",
  comparisonBar({
    title: "Spending per resident",
    description: "Fiscal 2024. Only services both places run are counted.",
    context: ", per resident, fiscal 2024",
    rows: [
      { label: STATE, amount: v(9_623), subject: true },
      { label: "Neighbor State", amount: v(8_870) },
      { label: LONG_NAME, amount: v(11_204) },
      { label: "Median state", amount: v(8_410) },
      { label: "Far Example State", amount: NR },
    ],
  }),
  true,
)}
</div>`,
)}

${section(
  "map",
  "Map",
  "All 50 states and DC, drawn at build time. Every state is a link with a spoken name that includes its value. Small Northeast states and DC get a labeled chip and leader line. Missing is a hatch, never the lightest color. The same values are in a list, which comes first on a phone.",
  example(
    "Illustrative · sample values, not real data",
    usMap({
      id: "sg-map",
      title: "Spending per resident",
      description:
        "Sample values for a made-up measure, fiscal 2024. None of these numbers are real.",
      values: sampleMap(),
      legend: {
        title: "Illustrative spending per resident, in five groups",
        buckets: [
          "Under $5,000",
          "$5,000 to $6,999",
          "$7,000 to $8,999",
          "$9,000 to $10,999",
          "$11,000 or more",
        ],
        noData: "No data in this sample",
      },
      valueLabel: "Spending per resident",
    }),
    true,
  ),
)}

${section("lists", "Lists", "Top six plus everything else. The rest opens in a drawer with exact figures.", example("Illustrative · category list", categoryList({ title: "Where the money goes", description: "Fiscal 2024 spending by category.", parts: SPENDING, drawerId: "sg-rest", context: ", fiscal 2024" }), true))}

${section("tables", "Sort table", "A table the reader sorts by name or by any figure, without JavaScript. Name order comes first, figures sort largest first with ties by name, and a wide table scrolls in its own frame on a phone.", example("Illustrative · sample counts for fictional places", sampleSortTable(), true))}

${section(
  "states",
  "States",
  "Every block has a designed state for missing data, services a government doesn't run, empty results, errors and loading.",
  `<div class="sg-stack">
${example("Missing data", missingData({ body: "Example City didn't report police spending for fiscal 2024 to the Census Bureau. We leave a gap instead of showing zero.", source: { href: "#", label: "See what the city published" }, learnMore: { href: "/methods/#missing", label: "How we handle missing data" } }))}
${example("Doesn't apply", notApplicable({ title: "This city doesn't run its own schools", body: "Schools here are run by Example City Public Schools, a separate government with its own budget.", link: { href: "#", label: "About who runs what" } }))}
${example("Empty", emptyState({ title: "No places match “Springfeld”", body: "Try a state, or a city with more than 500,000 people. Checking the spelling can help too.", action: { href: "/places/", label: "Browse all places" } }))}
${example("Error", errorState({ title: "This chart didn't load", body: "Something went wrong on our side. Reload the page, or read the same numbers in the table.", action: { href: "/about/#contact", label: "Report a problem" } }))}
${example("Long place name", answerHeader({ context: `${LONG_NAME} · City government`, sentence: `${LONG_NAME} spent ${money(1_284_000_000, { words: true })} in fiscal 2024.`, display: show(v(1_284_000_000)), label: "Spending, fiscal 2024", comparison: compare(1_284, 1_301, "fiscal 2023"), level: 3 }), true)}
${example("Not reported, as the big number", answerHeader({ context: "Example City · City government", sentence: "Example City hasn't reported its fiscal 2024 spending yet.", display: show(NR), label: "Spending, fiscal 2024", whyHref: "/methods/#missing", level: 3 }), true)}
<div class="sg-loading">
${example("Loading · card", loading("Loading spending", "card"))}
${example("Loading · chart", loading("Loading chart", "chart"))}
${example("Loading · list", loading("Loading categories", "list"))}
</div>
</div>`,
)}

${section(
  "detail",
  "Detail",
  "Receipts, terms and drawers keep the surface calm and put the depth one tap away.",
  `<div class="cards">
${example("Receipt chip", `<p class="sg-row">${receipt}</p>`)}
${example("Data-through stamp", stamp)}
${example("Glossary term", `<div class="sg-prose"><p>The Census Bureau counts ${glossaryTerm({ term: "general spending", definition: "Spending on public services, leaving out utilities, liquor stores and pension funds that some governments run as businesses.", href: "/glossary/#general-spending" })}, so states can be compared fairly.</p></div>`)}
${example("Drawer", drawerDemo)}
${example("Go deeper", goDeeper({ name: "Example State Money Ledger", href: "#detail", line: "The state budget in detail, from an in-depth sister site.", level: 4 }))}
</div>`,
)}`;

  return page({
    title: "Style guide",
    description: "Design tokens and components for the site, with illustrative values.",
    body,
    stamp,
    mainClass: "sg",
  });
}
