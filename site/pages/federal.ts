// /federal/: what the federal government took in and spent, by Treasury's own 19 functions,
// the deficit (derived: receipts minus outlays), debt held by the public, twelve years of trend,
// this fiscal year so far, and federal awards to each state.
import { FEDERAL_FUNCTIONS, type FinanceRecord, type PlaceFile } from "../../schema/types.ts";
import type { Part } from "../ui/categories.ts";
import { hero } from "../ui/components/hero.ts";
import { card, changeInline, grid, linkCard, pageHead, stack } from "../ui/components/kit.ts";
import { tabBar } from "../ui/components/tabs.ts";
import { figure } from "../ui/figure.ts";
import { categoryList } from "../ui/components/category-list.ts";
import { page } from "../ui/components/frame.ts";
import { columns, section } from "../ui/components/layout.ts";
import { usMap, US_MAP_PLACES, type MapValue } from "../ui/components/map.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { statCard } from "../ui/components/stat-card.ts";
import { perHundredBar } from "../ui/components/per-hundred.ts";
import {
  date,
  fiscalYear,
  money,
  show,
  showPerPerson,
  type Display,
  MONTHS,
} from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { buckets } from "./buckets.ts";
import {
  federalFile,
  population,
  readerNotes,
  series,
  states,
  value,
  type SiteData,
} from "./data.ts";
import { heroViews } from "./hero-views.ts";
import {
  FEDERAL_FUNCTION_LABELS,
  FEDERAL_RECEIPT_LABELS,
  federalFunctionLabel,
  sentenceCase,
} from "./labels.ts";
import { deflator, realChange, realChangeOverMonths, trendPair } from "./inflation.ts";
import { term } from "./place.ts";
import { chip, chips, receiptRows, sourceChip, sourceRows } from "./receipts.ts";

const FY = { startMonth: 10, endMonth: 9 };
const fy = (year: number) => fiscalYear(year, FY);
const valueDisplay = (n: number): Display => show({ kind: "value", amount: n });

/** "2026-10" for October of federal fiscal 2027, which starts in October 2026. */
const calendarMonth = (fiscalYear: number, month: number): string =>
  `${month >= FY.startMonth ? fiscalYear - 1 : fiscalYear}-${String(month).padStart(2, "0")}`;

/** Treasury's function lines, with the negative ones (money flowing back) apart. */
/**
 * Treasury notes written for the pipeline, in the page's own words: the page says "deficit", never
 * "balance", and readers don't need to know how often the pipeline runs (review states-c 21, 32).
 */
function readerWords(note: string): string {
  return note
    .replace(
      /;? ?the pipeline refreshes them each run\./,
      "; we update them when Treasury publishes a new one.",
    )
    .replace(
      /^Balance is receipts minus (net )?outlays[;,] (so a )?negative (number )?is a deficit\.$/,
      "The deficit is net outlays minus receipts.",
    )
    .replace(
      /Balance is receipts minus outlays, so a negative number is a deficit\./,
      "The deficit is outlays minus receipts.",
    );
}

function outlayParts(
  data: SiteData,
  latest: FinanceRecord,
): { parts: Part[]; negatives: string[] } {
  const by = latest.spending.byFederalFunction;
  const negatives: string[] = [];
  const parts: Part[] = [];
  if (by === undefined) return { parts, negatives };
  for (const f of FEDERAL_FUNCTIONS) {
    const amount = by[f];
    if (amount.kind === "value" && amount.amount < 0) {
      negatives.push(`${FEDERAL_FUNCTION_LABELS[f]} (${money(amount.amount)})`);
      continue;
    }
    parts.push({
      label: FEDERAL_FUNCTION_LABELS[f],
      amount,
      receipt: receiptRows(data, latest, `spending.byFederalFunction.${f}`),
    });
  }
  return { parts, negatives };
}

/** Treasury's receipt lines for a fiscal year, in plain words. */
function receiptParts(data: SiteData, year: number): Part[] {
  const lines = data.federal.functions.get(year);
  if (lines === undefined) return [];
  return lines.receipts.map((r) => ({
    label: FEDERAL_RECEIPT_LABELS[r.code] ?? sentenceCase(r.name),
    amount: { kind: "value" as const, amount: r.amount },
    receipt: sourceRows(data, lines.sourceId, [r.code], `Treasury's line: ${r.name}.`),
  }));
}

function firstScreen(
  data: SiteData,
  file: PlaceFile,
  latest: FinanceRecord,
  previous: FinanceRecord | undefined,
): string {
  const out = value(latest.spending.total);
  const inn = value(latest.revenue.total);
  const label = fy(latest.fiscalYear);
  const sentence = `The federal government spent ${out === null ? "an unreported amount" : money(out, { words: true })} in ${label}.`;
  const gap = out === null || inn === null ? null : inn - out;
  const lede =
    inn === null || gap === null
      ? undefined
      : gap < 0
        ? `It took in ${money(inn, { words: true })}, so it borrowed to cover a deficit of ${money(-gap, { words: true })}.`
        : `It took in ${money(inn, { words: true })}, a surplus of ${money(gap, { words: true })}.`;
  const before = previous === undefined ? null : value(previous.spending.total);
  const change =
    out === null || before === null || previous === undefined
      ? null
      : realChange(
          data,
          FY,
          { year: latest.fiscalYear, amount: out },
          { year: previous.fiscalYear, amount: before },
          fy(previous.fiscalYear),
        );
  const people = population(file, latest.fiscalYear);
  const perPart =
    out === null
      ? ""
      : people === null
        ? `Spending per person waits for Census's ${latest.fiscalYear} population estimate.`
        : `That's ${figure({ display: showPerPerson(latest.spending.total, people), label: `Net outlays per person, ${label}`, size: "small" })} per person.`;
  const changePart =
    change === null
      ? ""
      : ` Spending was ${changeInline(change, change.text.charAt(0).toLowerCase() + change.text.slice(1))}.`;
  const records = series(file, "federal");
  const hv = heroViews(data, {
    id: "trend-hero",
    fy: FY,
    noun: "Spending",
    perWord: "Per person",
    points: records.map((r) => ({
      year: r.fiscalYear,
      total: r.spending.total,
      population: population(file, r.fiscalYear),
    })),
  });
  const d = deflator(data, FY, latest.fiscalYear);
  const header = hero({
    eyebrow: `Federal spending · ${fiscalYear(latest.fiscalYear, FY, "long").replace(/^f/, "F")}`,
    display: show(latest.spending.total),
    label: `Net outlays, ${label}`,
    receipt: receiptRows(data, latest, "spending.total"),
    title: sentence.replace(/\.$/, ""),
    detail: [perPart + changePart, lede === undefined ? "" : esc(lede)]
      .filter((x) => x !== "")
      .join(" "),
    views: hv?.views ?? {},
    // Until Census publishes the latest year's population, the per-person line stops a year
    // short, so the page opens on the after-inflation view.
    initial: people === null ? "adjusted" : "per-person",
    initialLabel: hv?.labels[people === null ? "adjusted" : "per-person"],
    foot: `${chips(chip(data, latest, "spending.total", `Net outlays, ${label}`, "outlays"), chip(data, latest, "revenue.total", `Receipts, ${label}`, "receipts"), d === null ? "" : d.chip(d.gapNote(records.map((r) => r.fiscalYear))))}${dataStamp({ through: fy(latest.fiscalYear), updated: data.updated, href: "/corrections/" })}`,
  });
  const note = `<div class="switch"><p class="switch-note">Figures are Treasury's ${term("net-outlays")} and receipts for each federal ${term("fiscal-year")}, which runs October to September.</p></div>`;
  const receipts = receiptParts(data, latest.fiscalYear);
  const { parts } = outlayParts(data, latest);
  const aside = [
    receipts.length === 0
      ? ""
      : perHundredBar({ title: "Of every $100 it took in", parts: receipts, level: 2 }),
    parts.length === 0 ? "" : perHundredBar({ title: "Of every $100 it spent", parts, level: 2 }),
  ].join("");
  return `${header}<div class="first-after">${note}<div class="first-aside">${aside}</div></div>`;
}

function cards(data: SiteData, latest: FinanceRecord, previous: FinanceRecord | undefined): string {
  const label = fy(latest.fiscalYear);
  const prevLabel = previous === undefined ? "" : fy(previous.fiscalYear);
  const change = (now: number | null, before: number | null, baseline = prevLabel) =>
    now === null || before === null || previous === undefined
      ? null
      : realChange(
          data,
          FY,
          { year: latest.fiscalYear, amount: now },
          { year: previous.fiscalYear, amount: before },
          baseline,
        );
  const inn = value(latest.revenue.total);
  const out = value(latest.spending.total);
  const innBefore = previous === undefined ? null : value(previous.revenue.total);
  const outBefore = previous === undefined ? null : value(previous.spending.total);
  const balance = inn === null || out === null ? null : inn - out;
  const balanceBefore = innBefore === null || outBefore === null ? null : innBefore - outBefore;
  const debt = value(latest.debtOutstanding);
  const debtBefore = previous === undefined ? null : value(previous.debtOutstanding);
  const summary = data.federal.summary?.years.find((y) => y.fiscalYear === latest.fiscalYear);
  const asOf = summary === undefined ? `the end of ${label}` : date(summary.debtHeldByPublic.asOf);
  const short = label.replace(/^f/, "F");
  const gapTitle = balance === null || balance < 0 ? "Deficit" : "Surplus";
  const year = statCard({
    title: short,
    figures: [
      {
        label: "Receipts",
        display: show(latest.revenue.total),
        comparison: change(inn, innBefore),
        exactLabel: `Receipts, ${label}`,
      },
      {
        label: "Net outlays",
        display: show(latest.spending.total),
        comparison: change(out, outBefore),
        exactLabel: `Net outlays, ${label}`,
      },
      ...(balance === null
        ? []
        : [
            {
              label: gapTitle,
              display: valueDisplay(Math.abs(balance)),
              comparison:
                balanceBefore === null || Math.sign(balanceBefore) !== Math.sign(balance)
                  ? null
                  : change(Math.abs(balance), Math.abs(balanceBefore)),
              exactLabel: `${gapTitle}, ${label}: receipts minus net outlays`,
            },
          ]),
    ],
    receipt: chips(
      chip(data, latest, "revenue.total", `Receipts, ${label}`, "receipts"),
      chip(data, latest, "spending.total", `Net outlays, ${label}`, "outlays"),
      balance === null
        ? ""
        : sourceChip(
            data,
            latest.receipts["spending.total"]?.sourceId ?? "",
            `${gapTitle}, ${label}`,
            ["1.8", "2.20"],
            `Derived: receipts (${money(inn ?? 0, { style: "exact" })}) minus net outlays (${money(out ?? 0, { style: "exact" })}).`,
            gapTitle.toLowerCase(),
          ),
    ),
  });
  const debtCard = statCard({
    title: "Debt held by the public",
    figures: [
      {
        label: `On ${asOf}`,
        display: show(latest.debtOutstanding),
        comparison: change(debt, debtBefore, "a year earlier"),
        exactLabel: `Debt held by the public, ${asOf}`,
      },
    ],
    note: `<p class="block-note">${icon("info", "icon")}<span>What the government owes investors, at home and abroad. It leaves out what it owes its own trust funds, such as Social Security's.</span></p>`,
    receipt: chip(data, latest, "debtOutstanding", `Debt held by the public, ${asOf}`),
  });
  return `<div class="cards">${year}${debtCard}</div>`;
}

function categories(data: SiteData, latest: FinanceRecord): { out: string; inn: string } {
  const label = fy(latest.fiscalYear);
  const { parts, negatives } = outlayParts(data, latest);
  const out = categoryList({
    title: "Where the money goes",
    description: `${label.replace(/^f/, "F")} net outlays by Treasury's budget functions.`,
    parts,
    drawerId: "outlays-rest",
    context: `, ${label}`,
  });
  const negativeNote =
    negatives.length === 0
      ? ""
      : `<p class="block-note">${icon("info", "icon")}<span>Shares are of spending before money that flows back in. Not in the list because they are negative, money coming back to the government: ${esc(negatives.join(", "))}. With them, net outlays are ${esc(money(value(latest.spending.total) ?? 0))}.</span></p>`;
  const receipts = receiptParts(data, latest.fiscalYear);
  const inn =
    receipts.length === 0
      ? ""
      : categoryList({
          title: "Where the money comes from",
          description: `${label.replace(/^f/, "F")} receipts by source.`,
          parts: receipts,
          drawerId: "receipts-rest",
          context: `, ${label}`,
        });
  return { out: `${out}${negativeNote}`, inn };
}

function trends(
  data: SiteData,
  file: PlaceFile,
): { span: string; receipts: string; outlays: string; balance: string; debt: string } | null {
  const records = series(file, "federal");
  if (records.length < 2) return null;
  const first = records[0]?.fiscalYear;
  const last = records.at(-1)?.fiscalYear;
  const chart = (
    id: string,
    title: string,
    label: string,
    pick: (r: FinanceRecord) => FinanceRecord["revenue"]["total"],
  ) =>
    trendPair(data, {
      id,
      title,
      points: records.map((r) => ({ year: r.fiscalYear, amount: pick(r) })),
      valueLabel: label,
      fy: FY,
    });
  const balance = trendPair(data, {
    fy: FY,
    id: "trend-balance",
    title: "Surplus or deficit",
    description: "Receipts minus net outlays. Below zero is a deficit.",
    points: records.map((r) => {
      const i = value(r.revenue.total);
      const o = value(r.spending.total);
      return {
        year: r.fiscalYear,
        amount:
          i === null || o === null
            ? { kind: "not_reported" as const }
            : { kind: "value" as const, amount: i - o },
      };
    }),
    valueLabel: "Surplus or deficit",
  });
  return {
    span: `Federal fiscal ${first} to ${last}. Charts are adjusted for inflation, with each year's actual dollars one tap away.`,
    receipts: chart("trend-receipts", "Receipts", "Receipts", (r) => r.revenue.total),
    outlays: chart("trend-outlays", "Net outlays", "Net outlays", (r) => r.spending.total),
    balance,
    debt: `${chart("trend-debt", "Debt held by the public", "Debt held by the public", (r) => r.debtOutstanding)}<p class="block-note">${icon("info", "icon")}<span>The ${term("debt-held-by-the-public")} at September 30 each year. It leaves out what the government owes its own trust funds.</span></p>`,
  };
}

function yearToDate(data: SiteData): string {
  const ytd = data.federal.ytd;
  if (ytd === null) return "";
  const [now, last] = ytd.years;
  if (now === undefined) return "";
  const months = now.months.map((m) => MONTHS[m.month - 1] ?? "").filter((m) => m !== "");
  const span = months.length === 1 ? months[0] : `${months[0]} to ${months.at(-1)}`;
  const vs = last === undefined ? "" : `the same months of ${fy(last.fiscalYear)}`;
  const [t1] = ytd.sourceIds ?? [];
  const t9 = ytd.sourceIds?.[1];
  const through = `${fy(now.fiscalYear)} through ${ytd.dataThroughLabel}`;
  const card = (title: string, n: number, before: number | undefined, items: string[]) =>
    statCard({
      title,
      figures: [
        {
          label: `${span}`,
          display: valueDisplay(Math.abs(n)),
          comparison:
            before === undefined || Math.sign(before) !== Math.sign(n)
              ? null
              : realChangeOverMonths(
                  data,
                  now.months.map((m) => ({
                    now: calendarMonth(now.fiscalYear, m.month),
                    before: calendarMonth(now.fiscalYear - 1, m.month),
                  })),
                  Math.abs(n),
                  Math.abs(before),
                  vs,
                ),
          exactLabel: `${title}, ${through}`,
        },
      ],
      receipt:
        t1 === undefined
          ? undefined
          : sourceChip(
              data,
              t1,
              `${title}, ${through}`,
              items,
              "Fiscal year to date, from the month-by-month rows of Table 1.",
            ),
    });
  const outlays = categoryList({
    title: "Spending so far, by function",
    parts: now.outlaysByFunction
      .filter((c) => c.amount >= 0)
      .map((c) => ({
        label: federalFunctionLabel(c.name),
        amount: { kind: "value" as const, amount: c.amount },
        receipt:
          t9 === undefined
            ? undefined
            : sourceRows(data, t9, [c.code], `Treasury's line: ${c.name}.`),
      })),
    drawerId: "ytd-rest",
    context: `, ${fy(now.fiscalYear)} through ${ytd.dataThroughLabel}`,
  });
  const notes = ytd.notes
    .slice(1)
    .map((n) => `<li>${esc(readerWords(n))}</li>`)
    .join("");
  return section({
    id: "this-year",
    title: `${fy(now.fiscalYear).replace(/^f/, "F")} so far`,
    intro: `The first ${ytd.monthsReported === 1 ? "month" : `${ytd.monthsReported} months`} of the federal fiscal year, from the latest Monthly Treasury Statement.`,
    body: `${dataStamp({ through: ytd.dataThroughLabel, updated: data.updated, href: "/corrections/" })}
<div class="cards">${card("Receipts", now.total.receipts, last?.total.receipts, ["Total receipts"])}${card("Net outlays", now.total.outlays, last?.total.outlays, ["Total outlays"])}${card(now.total.balance < 0 ? "Deficit" : "Surplus", now.total.balance, last?.total.balance, ["Deficit/surplus"])}</div>
${columns(outlays, `<div class="block"><h3 class="block-title">About these figures</h3><ul class="notes">${notes}</ul></div>`)}`,
  });
}

function toStates(data: SiteData): string {
  const national = data.flows.national;
  const flows = states(data).flatMap((s) => {
    const f = data.flows.byPlace.get(s.place.id);
    return f === undefined ? [] : [{ place: s.place, flows: f }];
  });
  if (flows.length === 0) return "";
  const year = flows[0]?.flows.fiscalYear ?? national?.fiscalYear ?? 0;
  const period = `federal fiscal ${year} (October ${year - 1} to September ${year})`;
  const grants = flows.flatMap((f) =>
    f.flows.perPerson.grants === null ? [] : [f.flows.perPerson.grants],
  );
  const groups = buckets(grants, 5);
  const values: Record<string, MapValue> = {};
  const allAwards: Record<string, string> = {};
  for (const p of US_MAP_PLACES) {
    const f = flows.find((x) => x.place.id === p.fips);
    const each = f?.flows.perPerson.grants ?? null;
    values[p.fips] = {
      bucket: each === null ? null : groups.of(each),
      label: each === null ? "No population estimate" : `${money(each)} in grants per resident`,
      href: f === undefined ? "/places/" : `/${f.place.slug}/federal-money/`,
      sortValue: each ?? undefined,
    };
    const total = f?.flows.perPerson.total ?? null;
    allAwards[p.fips] = total === null ? "No estimate" : money(total);
  }
  const map = usMap({
    id: "grants-map",
    title: "Federal grants per resident",
    description: `Grants obligated for work in each state, ${period}. Most go to state and local governments: Medicaid, highways, schools and more. Each color holds about a fifth of the states, with breaks rounded to round numbers, so the ranges differ in width.`,
    values,
    legend: { title: `Grants per resident, ${period}`, buckets: groups.labels },
    valueLabel: "Grants per resident",
    secondary: {
      label: "Federal awards per resident (excluding direct payments)",
      values: allAwards,
    },
    level: 3,
  });
  const geo = flows[0]?.flows.sourceIds.find((id) => id.includes("geography")) ?? "";
  return section({
    id: "states",
    title: "Federal money in the states",
    intro: `Federal grants obligated for work in each state, ${period}. A different year from the state pages' Census figures, so the two are never added together.`,
    body: `${map}
<ul class="notes">
<li>These are ${term("obligation", "obligations")}: commitments recorded in the year, not cash paid out.</li>
<li>Place is where the work is done or the program runs, not where residents live.</li>
<li>Money a state passes on to cities, schools and people appears as going to the state; that pass-through isn't visible here.</li>
<li>The District of Columbia is a city and a state at once, so federal grants that elsewhere go to a state and to a city both go to it.</li>
<li>The list also shows federal awards per resident: grants, contracts, loans and other assistance. Direct payments such as Social Security and Medicare are left out, because USAspending records Medicare where claims are processed, not where beneficiaries live; they appear only in the national total.</li>
</ul>
<div class="row">${sourceChip(data, geo, `Federal awards by state, ${period}`)}</div>`,
  });
}

type FederalTab = "overview" | "revenue" | "spending" | "debt" | "this-year" | "states" | "sources";

const FEDERAL_TABS: readonly { key: FederalTab; label: string; path: string }[] = [
  { key: "overview", label: "Overview", path: "federal" },
  { key: "revenue", label: "Where it comes from", path: "federal/revenue" },
  { key: "spending", label: "Where it goes", path: "federal/spending" },
  { key: "debt", label: "Deficit & debt", path: "federal/debt" },
  { key: "this-year", label: "This year so far", path: "federal/this-year" },
  { key: "states", label: "Money to states", path: "federal/states" },
  { key: "sources", label: "Sources", path: "federal/sources" },
];

/**
 * The federal government's pages, in the place tab frame (redesign §4.1, step 8): Overview,
 * Where it comes from, Where it goes, Deficit & debt, This year so far, Money to states and
 * Sources. A tab with no data (no year-to-date file, no flows) is left out.
 */
export function renderFederalPages(data: SiteData): { path: string; html: string }[] {
  const file = federalFile(data);
  if (file === undefined) throw new Error("No federal place file (data/places/us.json)");
  const records = series(file, "federal").filter((r) => r.spending.total.kind === "value");
  const latest = records.at(-1);
  if (latest === undefined) throw new Error("No federal record with spending");
  const previous = records.find((r) => r.fiscalYear === latest.fiscalYear - 1);
  const { out, inn } = categories(data, latest);
  const tr = trends(data, file);
  const ytd = yearToDate(data);
  const states = toStates(data);
  const label = fy(latest.fiscalYear);
  const bodies: Record<FederalTab, string> = {
    overview: `${firstScreen(data, file, latest, previous)}${stack(
      card({
        id: "summary",
        title: `${label.replace(/^f/, "F")} at a glance`,
        body: cards(data, latest, previous),
      }),
      grid(
        3,
        ytd === ""
          ? ""
          : linkCard({
              href: "/federal/this-year/",
              eyebrow: "This year so far",
              big: "Month by month",
              text: "Receipts and outlays in the current fiscal year, against the same months a year earlier",
            }),
        states === ""
          ? ""
          : linkCard({
              href: "/federal/states/",
              eyebrow: "Money to states",
              big: "50 states and DC",
              text: "Federal grants per resident, on a map and as a list",
            }),
        linkCard({
          href: "/federal/debt/",
          eyebrow: "Deficit & debt",
          big: money(value(latest.debtOutstanding) ?? 0),
          text: "debt held by the public, and each year's surplus or deficit",
        }),
      ),
    )}`,
    revenue: `${pageHead({ title: "Where federal money comes from", sub: `${esc(label.replace(/^f/, "F"))} receipts by Treasury's categories.` })}${stack(
      inn === "" ? "" : card({ id: "receipts", title: "Every source", body: inn }),
      tr === null
        ? ""
        : card({
            id: "how-receipts-changed",
            title: "How receipts have changed",
            cap: esc(tr.span),
            body: tr.receipts,
          }),
    )}`,
    spending: `${pageHead({ title: "Where federal money goes", sub: `${esc(label.replace(/^f/, "F"))} net outlays by Treasury's budget functions.` })}${stack(
      card({ id: "outlays", title: "Every function", body: out }),
      tr === null
        ? ""
        : card({
            id: "how-outlays-changed",
            title: "How spending has changed",
            cap: esc(tr.span),
            body: tr.outlays,
          }),
    )}`,
    debt: `${pageHead({ title: "Deficit and debt", sub: "Each year's receipts minus net outlays, and the debt held by the public at the end of September." })}${stack(
      tr === null
        ? ""
        : card({ id: "balance", title: "Surplus or deficit", cap: esc(tr.span), body: tr.balance }),
      tr === null ? "" : card({ id: "debt", title: "Debt held by the public", body: tr.debt }),
    )}`,
    "this-year":
      ytd === ""
        ? ""
        : `${pageHead({ title: "This year so far", sub: "Treasury's monthly figures for the fiscal year under way." })}${stack(ytd)}`,
    states:
      states === ""
        ? ""
        : `${pageHead({ title: "Money to states", sub: "Federal grants for work in each state, per resident, from USAspending." })}${stack(states)}`,
    sources: `${pageHead({ title: "Sources", sub: "Treasury's Monthly Treasury Statement, Census population and USAspending, and every note on the figures." })}${stack(
      card({
        id: "about",
        title: "About these numbers",
        body: `<ul class="notes">${readerNotes(latest.notes)
          .map((n) => `<li>${esc(n)}</li>`)
          .join(
            "",
          )}</ul><p class="block-note">${icon("info", "icon")}<span><a href="/methods/#federal">How we count federal money</a> · <a href="/corrections/">Corrections</a> · <a href="/data/places/${esc(file.place.id)}.json">Download the federal data (JSON)</a></span></p>`,
      }),
    )}`,
  };
  const present = FEDERAL_TABS.filter((t) => bodies[t.key] !== "");
  const stamp = dataStamp({ through: label, updated: data.updated, href: "/corrections/" });
  return present.map((t) => ({
    path: t.path,
    html: page({
      title: t.key === "overview" ? "Federal government" : `${t.label} · Federal government`,
      description:
        "What the federal government took in and spent, by Treasury's budget functions, with the deficit, debt held by the public, this year so far and federal money in each state.",
      body: bodies[t.key],
      current: "federal",
      stamp,
      tabs: tabBar(
        "Federal government: sections",
        present.map((x) => ({ label: x.label, href: `/${x.path}/`, current: x.key === t.key })),
      ),
    }),
  }));
}

/** The federal Overview alone (kept for callers that render one page). */
export function renderFederal(data: SiteData): string {
  return renderFederalPages(data)[0]?.html ?? "";
}
