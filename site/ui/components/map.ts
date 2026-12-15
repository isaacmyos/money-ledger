// The US map: all 50 states and DC as a static SVG, drawn at build time from data/geo/states.json
// (see pipeline/geo). No map code reaches the browser. Every state is a real link with a spoken
// name that includes its value; fill comes from a CSS class per bucket, so no inline styles are
// needed (the site's Content-Security-Policy forbids them). "No data" is a hatch, never the lowest
// color. The same values sit in a list one tap away, which is also the easiest way to use the map
// on a phone, where the small Northeast states are tiny.
import { readFileSync } from "node:fs";
import { esc, heading, num, type HeadingLevel } from "../html.ts";

interface GeoState {
  fips: string;
  name: string;
  abbr: string;
  d: string;
  labelX: number;
  labelY: number;
  anchorX?: number;
  anchorY?: number;
}

interface GeoFile {
  /** x, y, width, height of the drawing. */
  viewBox: [number, number, number, number];
  states: GeoState[];
}

/** Ramp steps available in the design system: --map-1 (lowest) to --map-5. */
export const MAP_MAX_BUCKETS = 5;

export interface MapValue {
  /** 0 is the lowest group. null means no data, which is drawn as a hatch and never as a color. */
  bucket: number | null;
  /** The value in words, as shown in the list and read aloud: "$4,120 per resident". */
  label: string;
  href: string;
  /** The exact value, so "Highest first" orders states within a group, not just by group. */
  sortValue?: number | undefined;
}

export interface MapLegend {
  /** What the colors measure: "Spending per resident, fiscal 2024". */
  title: string;
  /** Words for each group, lowest first: ["Under $4,000", "$4,000 to $5,999", ...]. 2 to 5. */
  buckets: readonly string[];
  /** Words for the hatch; defaults to "No data". */
  noData?: string;
}

export interface UsMapProps {
  /** Unique on the page. */
  id: string;
  title: string;
  description?: string | undefined;
  /** A link after the description, to where the method is explained. */
  more?: { href: string; text: string } | undefined;
  /** One entry for every state and DC, keyed by two-digit FIPS code ("27" is Minnesota). */
  values: Readonly<Record<string, MapValue>>;
  legend: MapLegend;
  /** Column heading for the list: "Spending per resident". */
  valueLabel: string;
  /** A second measure shown only in the list, by FIPS code, e.g. all federal awards per resident. */
  secondary?: { label: string; values: Readonly<Record<string, string>> } | undefined;
  /** Words for the list's group-order option; defaults to "Highest first". */
  sortLabel?: string | undefined;
  /** Source chips for the values, shown under the caption like a stat card's. */
  receipt?: string | undefined;
  level?: HeadingLevel;
  /** False when a ranked list of the same values sits beside the map, so the list isn't twice. */
  list?: boolean | undefined;
}

const geo = JSON.parse(
  readFileSync(new URL("../../../data/geo/states.json", import.meta.url), "utf8"),
) as GeoFile;

/** Plain code-unit order, so the result never depends on the machine's locale. */
const byName = (a: GeoState, b: GeoState): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
const ALPHABETICAL = [...geo.states].sort(byName);

/** The 51 places the map draws, by name, for callers that need to fill in `values`. */
export const US_MAP_PLACES: readonly { fips: string; name: string; abbr: string }[] =
  ALPHABETICAL.map(({ fips, name, abbr }) => ({ fips, name, abbr }));

const CHIP_W = 24;
const CHIP_H = 14;
const DC_R = 9;

function checked(p: UsMapProps): void {
  const n = p.legend.buckets.length;
  if (n < 2 || n > MAP_MAX_BUCKETS)
    throw new RangeError(`"${p.title}": a legend needs 2 to ${MAP_MAX_BUCKETS} groups, got ${n}`);
  const missing = ALPHABETICAL.filter((s) => p.values[s.fips] === undefined).map((s) => s.name);
  if (missing.length > 0)
    throw new RangeError(
      `"${p.title}": no value for ${missing.join(", ")}. Use bucket: null for no data.`,
    );
  const known = new Set(geo.states.map((s) => s.fips));
  for (const [fips, value] of Object.entries(p.values)) {
    if (!known.has(fips)) throw new RangeError(`"${p.title}": ${fips} is not a state or DC`);
    const b = value.bucket;
    if (b !== null && (!Number.isInteger(b) || b < 0 || b >= n))
      throw new RangeError(`"${p.title}": ${fips} has bucket ${b}, outside 0 to ${n - 1}`);
  }
}

/**
 * The ramp step (1 to 5) for a group. Fewer groups than steps spread over the whole ramp (three
 * groups use steps 1, 3 and 5), so neighboring groups are as far apart as the ramp allows.
 */
function step(bucket: number, groups: number): number {
  return groups <= 1 ? 1 : Math.round((bucket * (MAP_MAX_BUCKETS - 1)) / (groups - 1)) + 1;
}

const fillClass = (bucket: number | null, groups: number): string =>
  bucket === null ? "map-none" : `map-b${step(bucket, groups)}`;
const inkClass = (bucket: number | null, groups: number): string =>
  bucket === null ? "map-ink-none" : `map-ink-${step(bucket, groups)}`;

function callout(s: GeoState, bucket: number | null, hatch: string, groups: number): string {
  if (s.anchorX === undefined || s.anchorY === undefined) return "";
  const isDc = s.abbr === "DC";
  const edge = isDc ? DC_R : CHIP_W / 2;
  const fill = bucket === null ? ` fill="${hatch}"` : "";
  const chip = isDc
    ? `<circle class="map-chip ${fillClass(bucket, groups)}"${fill} cx="${num(s.labelX)}" cy="${num(s.labelY - 3.5)}" r="${DC_R}"/>`
    : `<rect class="map-chip ${fillClass(bucket, groups)}"${fill} x="${num(s.labelX - CHIP_W / 2)}" y="${num(s.labelY - CHIP_H + 3.5)}" width="${CHIP_W}" height="${CHIP_H}" rx="3"/>`;
  return `<line class="map-leader" x1="${num(s.labelX - edge)}" y1="${num(s.labelY - 3.5)}" x2="${num(s.anchorX)}" y2="${num(s.anchorY)}"/><circle class="map-anchor" cx="${num(s.anchorX)}" cy="${num(s.anchorY)}" r="1.6"/>${chip}`;
}

function stateLink(s: GeoState, v: MapValue, hatch: string, groups: number): string {
  // The link's name starts with the visible label, the abbreviation, so speech input can say
  // "click MN" (WCAG 2.5.3, label in name). No <title>: the browser's slow grey tooltip gives way
  // to the site's own (interactions.ts), which shows this same name.
  const name = `${s.abbr}, ${s.name}: ${v.label}`;
  const fill = v.bucket === null ? ` fill="${hatch}"` : "";
  const label = `<text class="map-label ${inkClass(v.bucket, groups)}" x="${num(s.labelX)}" y="${num(s.labelY)}" text-anchor="middle" aria-hidden="true">${esc(s.abbr)}</text>`;
  return `<a class="map-state" href="${esc(v.href)}" data-fips="${esc(s.fips)}" aria-label="${esc(name)}"><path class="map-shape ${fillClass(v.bucket, groups)}"${fill} d="${s.d}"/>${callout(s, v.bucket, hatch, groups)}${label}</a>`;
}

function legendHtml(p: UsMapProps, hatch: string, hasNoData: boolean): string {
  const items = p.legend.buckets
    .map(
      (words, i) =>
        `<li><span class="map-swatch ${fillClass(i, p.legend.buckets.length)}" aria-hidden="true"></span>${esc(words)}</li>`,
    )
    .join("");
  const none = hasNoData
    ? `<li><svg class="map-swatch map-swatch--none" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect width="16" height="16" fill="${hatch}"/></svg>${esc(p.legend.noData ?? "No data")}</li>`
    : "";
  return `<div class="map-legend"><p class="map-legend-title" id="${esc(p.id)}-legend">${esc(p.legend.title)}</p><ul aria-labelledby="${esc(p.id)}-legend">${items}${none}</ul></div>`;
}

function listHtml(p: UsMapProps): string {
  const noData = p.legend.noData ?? "No data";
  const group = (v: MapValue): string =>
    v.bucket === null ? noData : (p.legend.buckets[v.bucket] ?? "");
  const row = (s: GeoState): string => {
    const v = p.values[s.fips] as MapValue;
    const cell = v.bucket === null ? `<span class="muted">${esc(v.label)}</span>` : esc(v.label);
    const extra =
      p.secondary === undefined ? "" : `<td>${esc(p.secondary.values[s.fips] ?? "")}</td>`;
    return `<tr><th scope="row"><a href="${esc(v.href)}">${esc(s.name)}</a></th><td>${cell}</td>${extra}<td class="muted">${esc(group(v))}</td></tr>`;
  };
  // Highest group first, no data last; exact values, then names, break ties.
  const rank = (s: GeoState): number => (p.values[s.fips] as MapValue).bucket ?? -1;
  const exact = (s: GeoState): number => (p.values[s.fips] as MapValue).sortValue ?? 0;
  const byGroup = [...ALPHABETICAL].sort((a, b) => rank(b) - rank(a) || exact(b) - exact(a));
  const sortId = `${p.id}-sort`;
  return `<details class="map-list">
<summary class="map-list-summary"><span>All 51 as a list</span><span class="map-list-hint">States and DC, with their values</span></summary>
<div class="map-list-body">
<fieldset class="segmented map-sort"><legend class="sr">Sort the list by</legend><label><input type="radio" name="${esc(sortId)}" value="name" checked><span>Name</span></label><label><input type="radio" name="${esc(sortId)}" value="group"><span>${esc(p.sortLabel ?? "Highest first")}</span></label></fieldset>
<div class="map-table-wrap"><table class="map-table">
<caption class="sr">${esc(p.title)}</caption>
<thead><tr><th scope="col">State</th><th scope="col">${esc(p.valueLabel)}</th>${p.secondary === undefined ? "" : `<th scope="col">${esc(p.secondary.label)}</th>`}<th scope="col">Group</th></tr></thead>
<tbody class="map-by-name">${ALPHABETICAL.map(row).join("")}</tbody>
<tbody class="map-by-group">${byGroup.map(row).join("")}</tbody>
</table></div>
</div>
</details>`;
}

/** The map, its legend and the list of the same values. Throws if a state is missing. */
export function usMap(p: UsMapProps): string {
  checked(p);
  const groups = p.legend.buckets.length;
  // A little room on the right, so the callout chips of the small eastern states never touch
  // (or, in a clipping container, lose) the edge.
  const [vx, vy, vw, vh] = geo.viewBox;
  const box = [vx, vy, vw + 12, vh].join(" ");
  const hatchId = `${p.id}-nodata`;
  const hatch = `url(#${hatchId})`;
  const hasNoData = ALPHABETICAL.some((s) => (p.values[s.fips] as MapValue).bucket === null);
  const links = ALPHABETICAL.map((s) =>
    stateLink(s, p.values[s.fips] as MapValue, hatch, groups),
  ).join("\n");
  const titleId = `${p.id}-title`;
  const more = p.more === undefined ? "" : ` <a href="${esc(p.more.href)}">${esc(p.more.text)}</a>`;
  const sub =
    p.description === undefined ? "" : `<p class="block-sub">${esc(p.description)}${more}</p>`;
  const summary = `${p.title}. A map of the 50 states and DC; each state is a link. The list ${p.list === false ? "beside it" : "below"} has the same values.`;
  return `<figure class="block map-figure" id="${esc(p.id)}">
<figcaption class="block-head map-head">${heading(p.level ?? 3, p.title, "block-title", titleId)}${sub}${p.receipt ?? ""}</figcaption>
<div class="map-frame">
<svg class="map-svg" viewBox="${box}" role="group" aria-label="${esc(summary)}">
<defs><pattern id="${esc(hatchId)}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="map-hatch-bg" width="6" height="6"/><line class="map-hatch-line" x1="0" y1="0" x2="0" y2="6"/></pattern></defs>
${links}
</svg>
</div>
${legendHtml(p, hatch, hasNoData)}
${p.list === false ? "" : listHtml(p)}
</figure>`;
}
