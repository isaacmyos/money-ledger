// The comparison itself, as HTML: 2 to 4 states, one scope, one fiscal year they all share,
// spending per resident by function. Pure string functions with no Node imports, so the build
// (common pairs) and the browser (any other pick) render exactly the same thing.
//
// Fairness rules, in code:
// - Same scope and same fiscal year for every place, or no comparison.
// - A function is left out, by name, when any place's figure doesn't apply or isn't counted in
//   this measure (who runs what), rather than showing one side as zero.
// - Debt only when every place's debt is the same kind (debtKind).
import { SPENDING_FUNCTIONS, type SpendingFunction } from "../../schema/types.ts";
import { scopeSwitch } from "../ui/components/layout.ts";
import { emptyState } from "../ui/components/notices.ts";
import { receiptBody, receiptChip } from "../ui/components/receipt.ts";
import { figure } from "../ui/figure.ts";
import { show } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import {
  amountOf,
  type CompareData,
  type ComparePlace,
  type CompareScope,
  type CompareYear,
  type Lite,
} from "./compare-data.ts";
import { SCOPE_LABELS, SPENDING_LABELS } from "./labels.ts";
import { possessiveName } from "./names.ts";

/** "K–12 schools" in a phrase: only a capital that starts the label is lowered, never "Medicaid". */
const lowerFirst = (s: string): string =>
  /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;

export const MIN_PICKS = 2;
export const MAX_PICKS = 4;

export interface ComparePick {
  slugs: string[];
  scope: CompareScope;
}

/** Reads "?s=mn&s=wi&scope=state_government". Unknown or repeated states are dropped. */
export function parsePick(search: string, data: CompareData): ComparePick {
  const params = new URLSearchParams(search);
  const known = new Set(data.places.map((p) => p.slug));
  const slugs = [...new Set(params.getAll("s").map((s) => s.toLowerCase()))]
    .filter((s) => known.has(s))
    .slice(0, MAX_PICKS);
  const scope = params.get("scope") === "state_government" ? "state_government" : "state_and_local";
  return { slugs, scope };
}

export function pickQuery(slugs: readonly string[], scope: CompareScope): string {
  const states = slugs.map((s) => `s=${encodeURIComponent(s)}`).join("&");
  return `/compare/?${states}${scope === "state_government" ? "&scope=state_government" : ""}`;
}

function listNames(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function compareTitle(data: CompareData, slugs: readonly string[]): string {
  const names = slugs.map((s) => data.places.find((p) => p.slug === s)?.name ?? s);
  return `${listNames(names)} compared`;
}

/** The latest fiscal year every place has in this scope, with each place's record for it. */
function sharedYear(
  places: readonly ComparePlace[],
  scope: CompareScope,
): { year: number; records: CompareYear[] } | null {
  const lists = places.map((p) => p.scopes[scope] ?? []);
  const years = (lists[0] ?? [])
    .map((y) => y.year)
    .filter((year) => lists.every((list) => list.some((y) => y.year === year)))
    .sort((a, b) => b - a);
  const year = years[0];
  if (year === undefined) return null;
  return { year, records: lists.map((list) => list.find((y) => y.year === year) as CompareYear) };
}

const each = (l: Lite, people: number | null): Lite =>
  typeof l === "number" ? (people === null ? "nr" : l / people) : l;

const SCOPE_NOTE: Record<CompareScope, string> = {
  state_and_local:
    "The state government plus every local government in it, with money passed between them counted once.",
  state_government: "The state government alone, including the aid it sends to local governments.",
};

/** DC is a city and a state-equivalent at once, so set beside states it is a different kind of place. */
const DC_NOTE =
  "The District of Columbia is one government serving a single city, with no state government and no rural areas. It runs services that states and their cities and counties split elsewhere, and a city's costs are higher than a whole state's, so it is a different kind of place from the states beside it.";

/** Why some states look high: shown under every comparison. */
const NOTE: Record<CompareScope, string> = {
  state_and_local:
    "State and local governments together, so the split between state and local governments doesn't change the totals (utilities and transit are left out for everyone). Spending still reflects different costs, needs and choices: wages and prices, how many children or older residents a state has, its climate and geography.",
  state_government:
    "State governments only. A state that pays for services that cities, counties or school districts pay for elsewhere will look higher here, and its local governments lower. The state-and-local view counts every level together.",
};

const capitalize = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

export interface CompareLinks {
  /** Where the other scope of the same pick lives. */
  scopeHref: (scope: CompareScope) => string;
}

export function renderComparison(
  data: CompareData,
  pick: ComparePick,
  links: CompareLinks,
): string {
  const places = pick.slugs
    .map((s) => data.places.find((p) => p.slug === s))
    .filter((p): p is ComparePlace => p !== undefined);
  if (places.length < MIN_PICKS) {
    return emptyState({
      title: "Pick at least two states",
      body: `Choose ${MIN_PICKS} to ${MAX_PICKS} states above, or start from one of the common comparisons below.`,
      level: 2,
    });
  }
  const switcher = scopeSwitch({
    label: "Which governments",
    options: (["state_and_local", "state_government"] as const).map((s) => ({
      label: SCOPE_LABELS[s].short,
      href: links.scopeHref(s),
      current: s === pick.scope,
    })),
    // What the scope means is said once, under the matrix's title.
    note: "",
  });
  const shared = sharedYear(places, pick.scope);
  if (shared === null) {
    return `${switcher}${emptyState({
      title: "No year in common",
      body: `These places have no ${SCOPE_LABELS[pick.scope].short.toLowerCase()} figures for the same fiscal year, so they can't be compared fairly.`,
      level: 2,
    })}`;
  }
  const { records } = shared;
  const label = records[0]?.label ?? String(shared.year);
  const scopeWords = SCOPE_LABELS[pick.scope].short.toLowerCase();
  const context = `, per resident, ${label}, ${scopeWords}`;

  // Every state on the site that has this year, for the US median column.
  const peers = data.places.flatMap((p) => {
    const y = (p.scopes[pick.scope] ?? []).find((x) => x.year === shared.year);
    return y === undefined ? [] : [y];
  });
  const median = (pickValue: (y: CompareYear) => Lite): number | null => {
    const nums = peers
      .map((y) => each(pickValue(y), y.population))
      .filter((v): v is number => typeof v === "number")
      .sort((a, b) => a - b);
    if (nums.length === 0) return null;
    const mid = Math.floor(nums.length / 2);
    return nums.length % 2 === 1
      ? (nums[mid] as number)
      : ((nums[mid - 1] as number) + (nums[mid] as number)) / 2;
  };

  const periods = new Set(records.map((y) => y.period));
  const when =
    periods.size === 1
      ? `${capitalize(label)} is ${records[0]?.period ?? ""} for every state shown.`
      : `${capitalize(label)} covers different months in each state: ${places
          .map((p, i) => `${p.name}, ${records[i]?.period ?? ""}`)
          .join("; ")}.`;

  interface Row {
    label: string;
    pickValue: (y: CompareYear) => Lite;
    sourceOf: (y: CompareYear) => string | null;
    what: string;
  }
  const rows: Row[] = [];
  const totals: Row[] = [
    {
      label: "Spending",
      pickValue: (y) => y.total,
      sourceOf: (y) => y.totalSource,
      what: "spending",
    },
    {
      label: "Revenue",
      pickValue: (y) => y.revenue ?? "nr",
      sourceOf: (y) => y.revenueSource ?? null,
      what: "revenue",
    },
  ];
  const kinds = new Set(records.map((y) => y.debtKind));
  if (kinds.size === 1)
    totals.push({
      label: "Debt per resident",
      pickValue: (y) => y.debt,
      sourceOf: (y) => y.totalSource,
      what: "debt",
    });

  // Who runs what: leave a function out when any place's figure doesn't apply or isn't counted.
  const excluded: string[] = [];
  const included: { f: SpendingFunction; mean: number }[] = [];
  for (const f of SPENDING_FUNCTIONS) {
    const values = records.map((y) => y.functions[f]);
    if (values.some((v) => v === "na" || v === "ob")) {
      excluded.push(SPENDING_LABELS[f].list);
      continue;
    }
    const nums = records.flatMap((y) => {
      const v = each(y.functions[f], y.population);
      return typeof v === "number" ? [v] : [];
    });
    const mean = nums.length === 0 ? 0 : nums.reduce((a, b) => a + b, 0) / nums.length;
    included.push({ f, mean: f === "other" ? -1 : mean });
  }
  included.sort((a, b) => b.mean - a.mean);
  for (const { f } of included)
    rows.push({
      label: SPENDING_LABELS[f].list,
      pickValue: (y) => y.functions[f],
      sourceOf: (y) => y.functionSource,
      what: lowerFirst(SPENDING_LABELS[f].list),
    });
  const leftOut =
    excluded.length === 0
      ? ""
      : `<p class="block-note">${icon("outside", "icon")}<span>Not compared, because the figure doesn't apply or isn't counted in this measure for at least one place: ${esc(excluded.join(", "))}.</span></p>`;

  const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  const SHAPES = ["●", "■", "▲", "◆"];
  const tr = (r: Row): string => {
    const values = places.map((p, i) => {
      const y = records[i] as CompareYear;
      return each(r.pickValue(y), y.population);
    });
    const nums = values.filter((v): v is number => typeof v === "number");
    const usMedian = median(r.pickValue);
    const max = Math.max(0, ...nums, usMedian ?? 0);
    const least = Math.min(...nums);
    const largest = Math.max(...nums);
    const first = typeof values[0] === "number" ? values[0] : null;
    const dots: string[] = [];
    const cells = places
      .map((p, i) => {
        const y = records[i] as CompareYear;
        const v = values[i] as Lite;
        const amount = amountOf(v);
        const source = r.sourceOf(y);
        const known = source === null ? undefined : data.sources[source];
        const fig = figure({
          display: show(amount),
          label: `${p.name}: ${r.what}${context}`,
          size: "small",
          receipt:
            known === undefined
              ? undefined
              : receiptBody(known, {
                  sourceId: known.id,
                  items: [],
                  note: `Per resident: the amount divided by ${possessiveName(p.name)} population on July 1, ${y.year}${y.population === null ? "" : ` (${y.population.toLocaleString("en-US")})`}.`,
                }),
        });
        if (typeof v !== "number") return `<td class="cmp-cell">${fig}</td>`;
        // Shade runs from the row's smallest state (1) to its largest (5).
        const shade = largest > least ? 1 + Math.round((4 * (v - least)) / (largest - least)) : 3;
        const top = nums.length > 1 && v === largest;
        const diff =
          i === 0 || first === null || first <= 0
            ? `<span class="cmp-d muted">—</span>`
            : `<span class="cmp-d">${esc(`${v >= first ? "+" : "−"}${Math.round((Math.abs(v - first) / first) * 100)}%`)}</span>`;
        // In the dot plot each state is its own mark at its value, on the row's own scale.
        dots.push(
          `<svg x="${(max > 0 ? (100 * v) / max : 0).toFixed(2)}%" overflow="visible"><text class="cmp-mark s${i + 1}" y="14" text-anchor="middle">${SHAPES[i]}</text></svg>`,
        );
        return `<td class="cmp-cell h${shade}${top ? " cmp-top" : ""}"><span class="cmp-v">${fig}${top ? `<span class="sr"> (the largest of these)</span>` : ""}</span>${diff}</td>`;
      })
      .join("");
    const medianTick =
      usMedian === null || max <= 0
        ? ""
        : `<line class="cmp-med" x1="${((100 * usMedian) / max).toFixed(2)}%" x2="${((100 * usMedian) / max).toFixed(2)}%" y1="2" y2="16"/>`;
    const plot = `<td class="cmp-plot" colspan="${places.length + 1}"><svg class="cmp-plot-svg" width="100%" height="18" aria-hidden="true" focusable="false"><line class="cmp-axis" x1="0" x2="100%" y1="9" y2="9"/>${medianTick}${dots.join("")}</svg></td>`;
    return `<tr class="cmpx-row"><th scope="row">${esc(r.label)}</th>${cells}<td class="cmp-cell cmp-us">${usMedian === null ? `<span class="muted">—</span>` : esc(money0(usMedian))}</td>${plot}</tr>`;
  };

  const heads = places
    .map(
      (p, i) =>
        `<th scope="col" class="cmp-state s${i + 1}"><span class="cmp-key" aria-hidden="true">${SHAPES[i]}</span><a href="/${p.slug}/${pick.scope === "state_and_local" && p.scopes.state_government !== undefined ? "state-and-local/" : ""}">${esc(p.name)}</a></th>`,
    )
    .join("");
  const firstName = places[0]?.name ?? "";
  const toggle = `<div class="toggle js-only" role="group" aria-label="Show"><button type="button" data-show="table" aria-pressed="true">Amounts</button><button type="button" data-show="diff" aria-pressed="false">vs ${esc(firstName)}<span class="sr">, the difference in percent</span></button><button type="button" data-show="dots" aria-pressed="false">Dot plot</button></div>`;
  const matrix = `<section class="block cmpx" data-view="table" aria-labelledby="by-function-title">
<header class="block-head cmpx-head"><div><h2 class="block-title" id="by-function-title">Per resident, ${esc(label)}, ${esc(scopeWords)}</h2></div><div class="cmpx-tools">${switcher}${toggle}</div></header>
<div class="cmpx-wrap" tabindex="0" role="region" aria-labelledby="by-function-title"><table class="cmpx-table">
<caption class="sr">Spending, revenue and debt per resident, ${esc(label)}, ${esc(scopeWords)}, for each state and the median of every state</caption>
<thead><tr><td></td>${heads}<th scope="col" class="cmp-us">US median</th></tr></thead>
<tbody class="cmpx-totals">${totals.map(tr).join("")}</tbody>
<tbody><tr class="cmpx-sub"><th scope="rowgroup" colspan="${places.length + 2}">By function, largest first</th></tr>${rows.map(tr).join("")}</tbody>
</table></div>
<p class="cmpx-note">${esc(when.replace(/\u00a0/g, " "))} ${esc(SCOPE_NOTE[pick.scope])} Shading runs from each row's smallest to its largest, which is bold and underlined. In the dot plot each row runs from $0 to its largest value, and the upright line marks the US median.</p>
${leftOut}
</section>`;

  // Each chip names what it sources, so three "Census 2024" chips never sit side by side unlabeled.
  const chipFor = (id: string | null, field: string, what: string) => {
    const source = id === null ? undefined : data.sources[id];
    return source === undefined
      ? ""
      : receiptChip({
          source,
          ref: { sourceId: source.id, items: [] },
          field,
          short: `Census ${source.coversYear} · ${what}`,
        });
  };
  const sourceIds = new Map<string, { field: string; what: string }>();
  for (const y of records) {
    if (y.totalSource !== null)
      sourceIds.set(y.totalSource, { field: `Spending totals, ${label}`, what: "totals" });
    if (y.functionSource !== null)
      sourceIds.set(y.functionSource, {
        field: `Spending by function, ${label}`,
        what: y.functionSource === y.totalSource ? "spending" : "by function",
      });
  }
  const popIds = [
    ...new Set(records.map((y) => y.populationSource).filter((id): id is string => id !== null)),
  ];
  const sourceChips = [
    ...[...sourceIds].map(([id, { field, what }]) => chipFor(id, field, what)),
    ...popIds.map((id) => chipFor(id, `Population, July 1, ${shared.year}`, "population")),
  ].join("");

  return `<div class="compare-body">
${matrix}
<p class="block-note">${icon("info", "icon")}<span>${esc(NOTE[pick.scope])} We show the records side by side; we don't grade them.</span></p>
${places.some((p) => p.slug === "dc") ? `<p class="block-note">${icon("info", "icon")}<span>${esc(DC_NOTE)}</span></p>` : ""}
<div class="row">${sourceChips}</div>
</div>`;
}
