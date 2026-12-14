// A ranked list: one compact row per place (rank, name, an inline bar, the value), highest first.
// It replaces card grids that gave each place a card for one number, so the comparison the bars
// exist for reads at a glance. Built on the server in ranked order, which is what readers get
// without JavaScript; with it, a toggle re-sorts the rows A to Z and back (interactions.ts), and
// a search field can filter them (data-filter, as the place finder does). Bars are SVG geometry,
// never inline styles (CSP). An outlier (the District of Columbia, a city and a state at once)
// sits apart below the list, so it neither sets the scale nor hides among the states.
import { esc, pct } from "../html.ts";

export interface RankRow {
  name: string;
  href: string;
  /** What the bar and the order use; null (not reported) sorts last with no bar. */
  value: number | null;
  /** The value as shown: "$11,637". */
  text: string;
  /** A short note after the name: the state of a city, a different year, "Census estimate". */
  sub?: string | undefined;
  /** Links the row to the same place on a map (data-fips), for hover and focus. */
  fips?: string | undefined;
  /** Set apart below the list, and left out of the bar scale. */
  outlier?: boolean | undefined;
}

export interface RankListProps {
  /** The list's id: a search field's data-filter names it. */
  id: string;
  /** The list's accessible name: "States, state and local spending per resident". */
  label: string;
  /** Column words: the place and the value ("State", "Per resident"). */
  nameLabel: string;
  valueLabel: string;
  rows: readonly RankRow[];
  /** Why the outlier sits apart, shown above it. */
  outlierNote?: string | undefined;
  /** A bounded box that scrolls inside the page, with the column words kept in view. */
  bounded?: boolean | undefined;
  /** Two columns on wide screens, for a long list in a full-width card. */
  columns?: boolean | undefined;
  /**
   * On narrow screens, the first rows only until the reader asks for all: a checkbox, so it
   * works without JavaScript. `noun` names the rows ("Show all 50 states").
   */
  phoneLimit?: { rows: number; noun: string } | undefined;
}

const key = (s: string): string => s.toLowerCase();

function row(r: RankRow, rank: number | null, max: number): string {
  const share = r.value === null || max <= 0 ? null : Math.max(0.005, Math.min(1, r.value / max));
  const bar =
    share === null
      ? `<span class="rank-bar"></span>`
      : `<svg class="rank-bar" width="100%" height="6" aria-hidden="true" focusable="false"><rect class="rank-track" width="100%" height="6" rx="3"/><rect class="rank-fill" width="${pct(share)}" height="6" rx="3"/></svg>`;
  const sub = r.sub === undefined ? "" : `<span class="rank-sub">${esc(r.sub)}</span>`;
  const fips = r.fips === undefined ? "" : ` data-fips="${esc(r.fips)}"`;
  const n = rank === null ? "" : String(rank);
  return `<li data-name="${esc(key(r.name))}" data-rank="${rank ?? 999}"${fips}><span class="rank-n" aria-hidden="true">${n}</span><span class="rank-what"><a class="rank-name" href="${esc(r.href)}">${esc(r.name)}</a>${sub}</span>${bar}<span class="rank-val">${esc(r.text)}</span></li>`;
}

/** Highest first; not reported last; names break ties, in plain code-unit order. */
function ranked(rows: readonly RankRow[]): RankRow[] {
  return [...rows].sort(
    (a, b) =>
      (b.value ?? -Infinity) - (a.value ?? -Infinity) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
}

export function rankList(p: RankListProps): string {
  const main = ranked(p.rows.filter((r) => r.outlier !== true));
  const apart = ranked(p.rows.filter((r) => r.outlier === true));
  const max = Math.max(0, ...main.map((r) => r.value ?? 0));
  let rank = 0;
  const items = main.map((r) => row(r, r.value === null ? null : ++rank, max)).join("");
  const extra =
    apart.length === 0
      ? ""
      : `${p.outlierNote === undefined ? "" : `<p class="rank-note">${esc(p.outlierNote)}</p>`}<ul class="rank-list rank-list--apart" role="list">${apart.map((r) => row(r, null, max)).join("")}</ul>`;
  const sort = `<div class="seg rank-sort js-only" role="group" aria-label="Order"><button type="button" aria-pressed="true" data-sort="rank">Highest first</button><button type="button" aria-pressed="false" data-sort="name">A to Z</button></div>`;
  const mods = `${p.bounded === true ? " rank--bounded" : ""}${p.columns === true ? " rank--cols" : ""}`;
  const more =
    p.phoneLimit === undefined || main.length <= p.phoneLimit.rows
      ? ""
      : `<input class="rank-all" type="checkbox" id="${esc(p.id)}-all"><label class="rank-more" for="${esc(p.id)}-all">Show all ${main.length} ${esc(p.phoneLimit.noun)}</label>`;
  const limited = more === "" ? "" : ` rank--limit${p.phoneLimit?.rows ?? ""}`;
  return `<div class="rank${mods}${limited}" id="${esc(p.id)}">${sort}<div class="rank-box"${p.bounded === true ? ` tabindex="0" role="region" aria-label="${esc(p.label)}"` : ""}><p class="rank-head" aria-hidden="true"><span>${esc(p.nameLabel)}</span><span>${esc(p.valueLabel)}</span></p><ul class="rank-list" role="list" aria-label="${esc(p.label)}">${items}</ul>${more}${extra}</div></div>`;
}
