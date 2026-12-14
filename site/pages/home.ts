// The home page (redesign §6): a hero card with the national total, the headline, search and the
// map of every state; the national figures as KPI tiles, each for its own year; link cards to
// compare, transparency and audits; every state; and how to read the site.
import type { IndexEntry } from "../../schema/types.ts";
import { page } from "../ui/components/frame.ts";
import { card, grid, kpis, linkCard, note, stack, type Kpi } from "../ui/components/kit.ts";
import { searchField } from "../ui/components/layout.ts";
import { usMap, US_MAP_PLACES, type MapValue } from "../ui/components/map.ts";
import { rankList } from "../ui/components/rank-list.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { figure } from "../ui/figure.ts";
import { date, fiscalYear, money, show } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { buckets } from "./buckets.ts";
import { cities, federalFile, series, states, value, type SiteData } from "./data.ts";
import { comparePath } from "./neighbors.ts";
import { headline } from "./place.ts";
import { commonYear, rowOf } from "./places.ts";
import { chip, chips, receiptRows, sourceRows } from "./receipts.ts";

const FEDERAL_FY = { startMonth: 10, endMonth: 9 };

/** The home page's figures, each for its own latest year (redesign §6). */
function nationalKpis(data: SiteData): {
  tiles: Kpi[];
  sl: { sum: number; year: number; count: number } | null;
} {
  const tiles: Kpi[] = [];
  const us = federalFile(data);
  const federal =
    us === undefined
      ? undefined
      : series(us, "federal")
          .filter((r) => r.spending.total.kind === "value")
          .at(-1);
  if (federal !== undefined) {
    const label = fiscalYear(federal.fiscalYear, FEDERAL_FY);
    tiles.push({
      display: show(federal.spending.total),
      label: `Federal government spent, ${label}`,
      exactLabel: `Federal net outlays, ${label}`,
      receipt: receiptRows(data, federal, "spending.total"),
      accent: true,
    });
  }
  // State and local spending in every state, same fiscal year, added up: Census's own measure,
  // one scope, one year, so the sum is meaningful.
  const year = Math.max(
    ...states(data).flatMap((s) => series(s, "state_and_local").map((r) => r.fiscalYear)),
  );
  const records = states(data).flatMap((s) =>
    series(s, "state_and_local").filter((r) => r.fiscalYear === year),
  );
  const amounts = records.map((r) => value(r.spending.total));
  let sl: { sum: number; year: number; count: number } | null = null;
  if (records.length > 0 && amounts.every((a) => a !== null)) {
    const sum = amounts.reduce<number>((a, b) => a + (b ?? 0), 0);
    sl = { sum, year, count: records.length };
    const sourceId = records[0]?.receipts["spending.total"]?.sourceId ?? "";
    tiles.push({
      display: show({ kind: "value", amount: sum }),
      label: `State and local governments spent, ${fiscalYear(year, { startMonth: 7, endMonth: 6 })}`,
      exactLabel: `State and local general spending, all states, fiscal ${year}`,
      receipt: sourceRows(
        data,
        sourceId,
        records[0]?.receipts["spending.total"]?.items ?? [],
        `The sum of ${records.length} state-and-local general expenditure figures for fiscal ${year}, one per state and DC.`,
      ),
    });
  }
  if (federal !== undefined && federal.debtOutstanding.kind === "value") {
    const asOf = data.federal.summary?.years.find((y) => y.fiscalYear === federal.fiscalYear)
      ?.debtHeldByPublic.asOf;
    const when = asOf === undefined ? `end of fiscal ${federal.fiscalYear}` : date(asOf);
    tiles.push({
      display: show(federal.debtOutstanding),
      label: `Federal debt held by the public, ${when}`,
      exactLabel: `Federal debt held by the public, ${when}`,
      receipt: receiptRows(data, federal, "debtOutstanding"),
    });
  }
  tiles.push({
    display: show({ kind: "value", amount: data.places.length }, "count"),
    label: "Places on this site",
    exactLabel: "Places on this site",
    sub: `<a href="/places/">Every state and city</a>`,
  });
  return { tiles, sl };
}

/** States side by side use state and local together: the only fair comparison, whoever runs what. */
function map(data: SiteData): string {
  const list = states(data);
  const heads = list.map((s) => ({ file: s, lead: headline(s, "state_and_local") }));
  const year = Math.max(...heads.map((h) => h.lead?.year ?? 0));
  const known = heads.flatMap((h) =>
    h.lead?.year === year && h.lead.perResident !== null ? [h.lead.perResident] : [],
  );
  if (known.length === 0) return "";
  const groups = buckets(known, 5);
  // The map's receipts, as the totals above it have: one Census table and one population table
  // serve all 51 values (review I11).
  const sample = list
    .flatMap((s) => series(s, "state_and_local").filter((r) => r.fiscalYear === year))
    .find((r) => r.spending.total.kind === "value");
  const receipt =
    sample === undefined
      ? ""
      : chips(
          chip(
            data,
            sample,
            "spending.total",
            `State and local spending, fiscal ${year}`,
            "spending",
          ),
          chip(data, sample, "population", `Population, July 1, ${year}`, "population"),
        );
  const values: Record<string, MapValue> = {};
  for (const p of US_MAP_PLACES) {
    const h = heads.find((x) => x.file.place.id === p.fips);
    const each = h?.lead?.year === year ? (h.lead.perResident ?? null) : null;
    values[p.fips] = {
      bucket: each === null ? null : groups.of(each),
      label: each === null ? "No data" : `${money(each)} per resident`,
      href: h === undefined ? "/places/" : `/${h.file.place.slug}/`,
      sortValue: each ?? undefined,
    };
  }
  return `<div id="map">${usMap({
    id: "home-map",
    title: `State and local spending per resident, fiscal ${year}`,
    description:
      "Each state's government and its local governments together, per resident: the fair way to compare states.",
    more: { href: "/methods/#scope", text: "How we count" },
    receipt,
    values,
    legend: {
      title: `State and local spending per resident, fiscal ${year}`,
      buckets: groups.labels,
    },
    valueLabel: "Spending per resident",
    level: 2,
    // The ranked list further down the page has the same values.
    list: false,
  })}</div>`;
}

export function renderHome(data: SiteData, index: readonly IndexEntry[]): string {
  const names = index.filter((e) => e.kind !== "federal").map((e) => e.name);
  const hasCities = cities(data).length > 0;
  const stateYear = commonYear(states(data), "state_and_local");
  const { tiles, sl } = nationalKpis(data);
  const us = federalFile(data);
  const fedLatest =
    us === undefined
      ? undefined
      : series(us, "federal")
          .filter((r) => r.spending.total.kind === "value")
          .at(-1);
  const fedWords =
    fedLatest?.spending.total.kind === "value"
      ? `The federal government spent ${money(fedLatest.spending.total.amount, { words: true })} in ${fiscalYear(fedLatest.fiscalYear, FEDERAL_FY)}`
      : "";
  const slWords =
    sl === null
      ? ""
      : `state and local governments ${money(sl.sum, { words: true })} in fiscal ${sl.year}`;
  const heroCard = `<section class="card hero home-hero" aria-labelledby="hero-title">
<div class="hero-glow" aria-hidden="true"></div>
<div class="hero-body"><div class="hero-text">
<p class="eyebrow"><span class="dot" aria-hidden="true"></span>${sl === null ? "Every state" : `All ${sl.count === 51 ? "50 states and DC" : `${sl.count} states`} · fiscal ${sl.year}`}</p>
${sl === null ? "" : `<p class="hero-num">${figure({ display: show({ kind: "value", amount: sl.sum }), label: `State and local general spending, all states, fiscal ${sl.year}`, size: "hero-num" })}</p>`}
<h1 class="hero-title" id="hero-title">Where public money comes from, and where it goes</h1>
<p class="hero-detail">${esc([fedWords, slWords].filter((w) => w !== "").join(", and "))}${fedWords === "" && slWords === "" ? "" : "."} Each figure keeps its own year; they're never added.</p>
</div>
${searchField({ id: "home-search", label: hasCities ? "Find a state or city" : "Find a state", placeholder: hasCities ? "Minnesota, Chicago…" : "Minnesota, Texas…", action: "/places/", suggestions: names })}
</div>
<div class="hero-chart"><div class="fig-panel">${map(data)}</div></div>
</section>`;
  const body = `${heroCard}
${stack(
  kpis("The national picture: each figure for its own latest year", tiles),
  grid(
    3,
    linkCard({
      href: comparePath(["mn", "wi"]),
      eyebrow: "Compare states",
      big: "Side by side",
      text: 'Spending per resident for the same year and the same governments. <span class="lk-more">Minnesota and Wisconsin, California and Texas, or any states</span>',
    }),
    linkCard({
      href: "/transparency/",
      eyebrow: "Transparency",
      big: "16 criteria",
      text: "What each state publishes about its money, with the evidence for every answer",
    }),
    linkCard({
      href: "/audit-findings/",
      eyebrow: "What auditors found",
      big: "Single audits",
      text: "Findings in the federal single audits of every state and city here",
    }),
  ),
  card({
    id: "all",
    title: `Every state, ${stateYear === null ? "latest year" : `fiscal ${stateYear}`}`,
    cap: 'State and local governments together, spending per resident. The federal government has its own pages: <a href="/federal/">Federal</a>.',
    body: rankList({
      id: "all-states",
      label: "States by state and local spending per resident",
      nameLabel: "State",
      valueLabel: "Per resident",
      rows: states(data).map((s) => rowOf(s, "state_and_local", stateYear)),
      outlierNote:
        "The District of Columbia is a city and a state at once, so it sits apart; the bars are scaled to the highest state.",
      columns: true,
      phoneLimit: { rows: 10, noun: "states" },
    }),
  }),
  note(
    `<p>We show what governments reported to the Census Bureau, the Treasury and USAspending, and how we counted it. Missing figures say so; they are never shown as zero. Tap any number for its exact value and source. <a href="/methods/">Read how we count</a>.</p>`,
    "How to read this site",
    2,
  ),
)}`;
  return page({
    title: "Every Tax Dollar",
    ask: "home",
    description:
      "Where public money comes from and where it goes: the federal government, every state and the largest cities, with every number linked to its official source.",
    body,
    stamp: dataStamp({
      through: "the latest published year",
      updated: data.updated,
      href: "/corrections/",
    }),
  });
}
