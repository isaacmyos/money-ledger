// The home page: what the site is in one sentence, a search, the national picture in three
// numbers, the map, and the way into comparing.
import type { IndexEntry } from "../../schema/types.ts";
import { page } from "../ui/components/frame.ts";
import { linkList, searchField, section } from "../ui/components/layout.ts";
import { usMap, US_MAP_PLACES, type MapValue } from "../ui/components/map.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { statCard } from "../ui/components/stat-card.ts";
import { date, fiscalYear, money, show } from "../ui/format.ts";
import { buckets } from "./buckets.ts";
import { cities, federalFile, series, states, value, type SiteData } from "./data.ts";
import { comparePath } from "./neighbors.ts";
import { headline } from "./place.ts";
import { chip, chips, sourceChip } from "./receipts.ts";

const FEDERAL_FY = { startMonth: 10, endMonth: 9 };

function nationalPicture(data: SiteData): string {
  const cards: string[] = [];
  const us = federalFile(data);
  const federal =
    us === undefined
      ? undefined
      : series(us, "federal")
          .filter((r) => r.spending.total.kind === "value")
          .at(-1);
  if (federal !== undefined) {
    const label = fiscalYear(federal.fiscalYear, FEDERAL_FY);
    cards.push(
      statCard({
        title: "Federal government spent",
        figures: [
          {
            label: `Net outlays, ${label}`,
            display: show(federal.spending.total),
            exactLabel: `Federal net outlays, ${label}`,
          },
        ],
        receipt: chip(data, federal, "spending.total", `Federal net outlays, ${label}`),
      }),
    );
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
  if (records.length > 0 && amounts.every((a) => a !== null)) {
    const sum = amounts.reduce<number>((a, b) => a + (b ?? 0), 0);
    const sourceId = records[0]?.receipts["spending.total"]?.sourceId ?? "";
    cards.push(
      statCard({
        title: "State and local governments spent",
        figures: [
          {
            label: `All ${records.length === 51 ? "50 states and DC" : `${records.length} states`}, ${fiscalYear(year, { startMonth: 7, endMonth: 6 })}`,
            display: show({ kind: "value", amount: sum }),
            exactLabel: `State and local general spending, all states, fiscal ${year}`,
          },
        ],
        receipt: sourceChip(
          data,
          sourceId,
          `State and local spending, fiscal ${year}`,
          records[0]?.receipts["spending.total"]?.items ?? [],
          `The sum of ${records.length} state-and-local general expenditure figures for fiscal ${year}, one per state and DC.`,
        ),
      }),
    );
  }
  if (federal !== undefined && federal.debtOutstanding.kind === "value") {
    const asOf = data.federal.summary?.years.find((y) => y.fiscalYear === federal.fiscalYear)
      ?.debtHeldByPublic.asOf;
    const when = asOf === undefined ? `end of fiscal ${federal.fiscalYear}` : date(asOf);
    cards.push(
      statCard({
        title: "Federal debt held by the public",
        figures: [
          {
            label: `On ${when}`,
            display: show(federal.debtOutstanding),
            exactLabel: `Federal debt held by the public, ${when}`,
          },
        ],
        receipt: chip(data, federal, "debtOutstanding", `Federal debt held by the public, ${when}`),
      }),
    );
  }
  return section({
    id: "national",
    title: "The national picture",
    intro:
      "Each figure is for its own latest year. Tap a number for the exact amount, or the chip for its source.",
    body: `<div class="cards">${cards.join("")}</div>`,
  });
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
  return section({
    id: "map",
    title: "State by state",
    intro: `What state and local governments together spent per resident in fiscal ${year}. Tap a state for the full picture.`,
    body: usMap({
      id: "home-map",
      title: `State and local spending per resident, fiscal ${year}`,
      description:
        "Census general spending by each state government and every local government in it, counted once, divided by the state's population. Counting both levels is the fair way to compare states, because states split services between levels differently. Each color holds about a fifth of the states, with breaks rounded to round numbers, so the ranges differ in width.",
      receipt,
      values,
      legend: {
        title: `State and local spending per resident, fiscal ${year}`,
        buckets: groups.labels,
      },
      valueLabel: "Spending per resident",
      level: 3,
    }),
  });
}

export function renderHome(data: SiteData, index: readonly IndexEntry[]): string {
  const names = index.filter((e) => e.kind !== "federal").map((e) => e.name);
  const hasCities = cities(data).length > 0;
  const stateLinks = states(data).map((s) => ({ label: s.place.name, href: `/${s.place.slug}/` }));
  const body = `<header class="intro home-intro">
<h1 class="intro-title">Where public money comes from, and where it goes</h1>
<p class="intro-lede">A nonpartisan record of how the federal government, every state${hasCities ? " and the largest cities" : ""} raise and spend public money. Every number links to its official source.</p>
${searchField({ id: "home-search", label: hasCities ? "Find a state or city" : "Find a state", placeholder: hasCities ? "Minnesota, Chicago…" : "Minnesota, Texas…", action: "/places/", suggestions: names })}
</header>
${nationalPicture(data)}
${map(data)}
${section({
  id: "compare",
  title: "Compare states",
  intro: "Spending per resident, side by side, for the same year and the same governments.",
  body: `${linkList({
    items: [
      { label: "Minnesota and Wisconsin", href: comparePath(["mn", "wi"]) },
      { label: "California and Texas", href: comparePath(["ca", "tx"]) },
      { label: "Florida and New York", href: comparePath(["fl", "ny"]) },
      { label: "Pick any states", href: "/compare/" },
    ],
    label: "Comparisons",
  })}`,
})}
${section({ id: "all", title: "Every state", body: linkList({ items: [{ label: "Federal government", href: "/federal/" }, ...stateLinks], short: true, label: "Every state" }) })}
${section({ id: "about-site", title: "How to read this site", body: `<p class="section-intro">We show what governments reported to the Census Bureau, the Treasury and USAspending, and how we counted it. Missing figures say so; they are never shown as zero. <a href="/methods/">Read how we count</a>.</p>` })}`;
  return page({
    title: "Every Tax Dollar",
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
