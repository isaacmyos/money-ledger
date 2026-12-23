// `refresh status`: for each dataset, how far its data runs, when it was last retrieved and what
// is due, with the file and setting to change. "Due" comes from the layer's own rule (the next
// period has ended, plus an allowance for the publisher), never from a guess about a release date.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DISCONTINUED_DAYS, GROUPS, LAYERS, type Layer } from "../layers.ts";
import { builtPlaces } from "./plan.ts";
import { expand, takeSnapshot } from "./snapshot.ts";
import type { Series } from "./series.ts";
import { folderOf } from "../lib/places.ts";
import { firstOf, itemAt, must } from "../../shared/must.ts";
import { updatedSinceRetrieved } from "../../shared/source-updated.ts";

/** "stopped" and "unusable": the layer's `discontinued` entry for the place holds (Discontinued). */
export type State = "ok" | "due" | "paused" | "unknown" | "stopped" | "unusable";

export interface PlaceStatus {
  placeId: string;
  /** The newest period in the data: "FY2026". */
  through: string | null;
  state: State;
  /** What is due and why, or when it will be. */
  says: string;
  /** The settings to change: "lastYear in pipeline/checkbooks/mi-detroit/config.ts". */
  change: readonly string[];
}

export interface LayerStatus {
  layer: Layer;
  /** Who runs it, in words: "scheduled (monthly)", "by hand", "a person (manual)". */
  runs: string;
  retrieved: string | null;
  places: readonly PlaceStatus[];
  /** One line for the whole layer: `places` holds a single entry whose placeId is the count. */
  national?: boolean;
  /** Files that didn't pass their schema while reading the status. */
  problems: readonly string[];
  /**
   * Receipts whose publisher updated the source after we retrieved it, by the portal's metadata
   * or the server's Last-Modified (`npm run refresh -- dates`): the sign a re-up is worth it.
   */
  since?: readonly { id: string; retrieved: string; updated: string }[];
}

const addMonths = (iso: string, months: number): string => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(d, last));
  return date.toISOString().slice(0, 10);
};
const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

/** Who runs a layer, in words. */
export function runsWords(layer: Layer): string {
  if (layer.paused !== undefined) return "paused";
  if (layer.runner === "person") return "a person";
  if (layer.runner === "local") return "by hand";
  if (GROUPS[layer.group].schedule.length > 0) return `scheduled (${layer.group})`;
  return "after its inputs";
}

/** The newest point across a place's series, by year. */
function newest(series: readonly Series[]): { period: string; year: number; ends: string } | null {
  let best: { period: string; year: number; ends: string } | null = null;
  for (const s of series)
    for (const p of s.points)
      if (p.year > 0 && (best === null || p.year > best.year))
        best = { period: p.period, year: p.year, ends: p.ends ?? `${p.year}-12-31` };
  return best;
}

/** A setting's file and name with the place's folder filled in, found on disk. */
export function knobsFor(root: string, layer: Layer, placeId: string): string[] {
  return (layer.knobs ?? []).map((k) => {
    let file = k.file.replace("{id}", placeId);
    if (placeId !== "") file = file.replace("{folder}", folderOf(root, placeId));
    if (file.includes("{folder}")) {
      const candidates = expand(root, [file.replace("{folder}", "*")]);
      const mine = candidates.filter(
        (c) =>
          candidates.length === 1 || readFileSync(join(root, c), "utf8").includes(`"${placeId}"`),
      );
      file = mine.length === 1 ? firstOf(mine) : file.replace("{folder}", "<place>");
    }
    return `${k.name} in ${file}`;
  });
}

export function placeStatus(
  root: string,
  layer: Layer,
  placeId: string,
  series: readonly Series[],
  today: string,
): PlaceStatus {
  const latest = newest(series);
  const through = latest?.period ?? null;
  const rule = layer.due;
  if (rule === undefined || latest === null)
    return {
      placeId,
      through,
      state: "unknown",
      says: rule === undefined ? "" : "no periods in the data",
      change: [],
    };
  const ended = layer.discontinued?.[placeId];
  if (ended !== undefined && latest.year <= ended.lastYear) {
    const until = addDays(ended.checked, DISCONTINUED_DAYS[ended.kind]);
    if (until > today)
      return {
        placeId,
        through,
        state: ended.kind,
        says: `${ended.kind} at the source: ${ended.says} (checked ${ended.checked}; look again from ${until.slice(0, 7)})`,
        change: [],
      };
  }
  const next = latest.year + 1;
  const nextEnds = addMonths(latest.ends, 12);
  const nextStarts = addDays(latest.ends, 1);
  const anchor = rule.from === "end" ? nextEnds : nextStarts;
  const dueOn = addMonths(anchor, rule.lagMonths);
  const verb =
    rule.from === "end"
      ? anchor <= today
        ? "ended"
        : "ends"
      : anchor <= today
        ? "began"
        : "begins";
  const what = `${next} ${verb} ${anchor}`;
  if (dueOn > today)
    return {
      placeId,
      through,
      state: "ok",
      says: `${what}; due from ${dueOn.slice(0, 7)}`,
      change: [],
    };
  return {
    placeId,
    through,
    state: "due",
    says: `${what}; due since ${dueOn.slice(0, 7)} (${rule.basis})`,
    change: knobsFor(root, layer, placeId),
  };
}

export function layerStatus(root: string, layer: Layer, today: string): LayerStatus {
  try {
    return readStatus(root, layer, today);
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error);
    return { layer, runs: runsWords(layer), retrieved: null, places: [], problems: [problem] };
  }
}

function readStatus(root: string, layer: Layer, today: string): LayerStatus {
  const runs = runsWords(layer);
  if (layer.checked !== undefined) {
    const dates = layer.checked.dates(root);
    const limit = addDays(today, -layer.checked.days);
    return {
      layer,
      runs,
      retrieved: null,
      problems: [],
      places: dates.map((d) => ({
        placeId: d.placeId,
        through: `checked ${d.checked}`,
        state: d.checked < limit ? "due" : "ok",
        says:
          d.checked < limit
            ? `last checked over ${must(layer.checked, "layer.checked").days} days ago`
            : "",
        change:
          d.checked < limit
            ? [...(layer.knobs ?? []).map((k) => `${k.name} in ${k.file}`), `see ${layer.method}`]
            : [],
      })),
    };
  }
  const snap = takeSnapshot(root, layer);
  const since = [...snap.sources]
    .flatMap(([id, r]) => {
      const u = r.updated;
      // updatedSinceRetrieved holds only for a dated update.
      return u !== undefined && updatedSinceRetrieved(u, r.retrieved)
        ? [{ id, retrieved: r.retrieved, updated: u.date ?? "" }]
        : [];
    })
    .sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id));
  const retrieved =
    [...snap.sources.values(), ...snap.downloads.values()]
      .map((r) => r.retrieved)
      .sort()
      .at(-1) ?? null;
  const byPlace = new Map<string, Series[]>();
  for (const s of snap.series.values())
    byPlace.set(s.placeId, [...(byPlace.get(s.placeId) ?? []), s]);
  const ids = byPlace.size > 0 ? [...byPlace.keys()].sort() : builtPlaces(root, layer);
  // A national layer moves all its places with one setting: it is due when its newest period is.
  const national = layer.run?.place === undefined;
  const places = national
    ? [
        {
          ...placeStatus(root, layer, "", [...snap.series.values()], today),
          placeId: `${ids.length}`,
        },
      ]
    : ids.map((id) => placeStatus(root, layer, id, byPlace.get(id) ?? [], today));
  const paused = layer.paused;
  const out =
    paused === undefined
      ? places
      : places.map((p) => ({ ...p, state: "paused" as const, says: paused }));
  return { layer, runs, retrieved, places: out, national, problems: snap.problems, since };
}

/** One layer's line and, below it, the places that are due (every place with `all`). */
export function renderStatus(
  statuses: readonly LayerStatus[],
  labelOf: (id: string) => string,
  all: boolean,
): string {
  const widths = [22, 22, 30, 11];
  const row = (cells: readonly string[]) =>
    cells
      .map((c, i) => (i < widths.length ? fit(c, itemAt(widths, i)).padEnd(itemAt(widths, i)) : c))
      .join("  ")
      .trimEnd();
  const lines = [row(["Dataset", "Runs", "Data through", "Retrieved", "State"])];
  for (const s of statuses) {
    const due = s.places.filter((p) => p.state === "due");
    const ended = s.places.filter((p) => p.state === "stopped" || p.state === "unusable");
    const count = s.national === true ? Number(s.places[0]?.placeId ?? 0) : s.places.length;
    const throughs = s.places.map((p) => p.through).filter((t): t is string => t !== null);
    // Hand-kept evidence is as old as its oldest check; data runs as far as its newest period.
    const through = (
      s.layer.checked !== undefined ? ([...throughs].sort()[0] ?? "-") : newestLabel(throughs)
    ).replace(/ \(.*$/, "");
    const throughCell = count > 1 ? `${through} (${count} places)` : through;
    const changes = [...new Set(due.flatMap((p) => p.change))];
    const shared =
      due.length > 1 && due.every((p) => p.change.join() === firstOf(due).change.join());
    const basis = s.layer.due?.basis;
    let state: string;
    if (s.layer.paused !== undefined) state = `paused: ${s.layer.paused}`;
    else if (s.problems.length > 0 && s.places.length === 0) state = "unreadable (below)";
    else if (due.length > 0 && (s.national === true || s.places.length === 1))
      state = `due: ${firstOf(due).says}`;
    else if (due.length > 0)
      state = `due for ${due.length} of ${s.places.length}${basis === undefined ? "" : ` (${basis})`}`;
    else if (s.layer.due === undefined && s.layer.checked === undefined)
      state = s.layer.runner === "ci" ? "ok: moves with its source" : "ok: no due rule";
    else
      state =
        s.national === true || s.places.length === 1 ? `ok: ${s.places[0]?.says ?? ""}` : "ok";
    if (ended.length > 0) state += `; ${endedWords(ended)}`;
    lines.push(row([s.layer.id, s.runs, throughCell, s.retrieved ?? "-", state]));
    const perPlace = s.national !== true && s.places.length > 1;
    const shown = perPlace ? (all ? s.places : due) : [];
    for (const p of shown) {
      const says = p.state === "due" ? p.says.replace(/ \(.*\)$/, "") : p.says;
      const change =
        p.state === "due" && !shared && p.change.length > 0 ? ` -> ${p.change.join("; ")}` : "";
      lines.push(
        `    ${fit(labelOf(p.placeId), 32).padEnd(32)}  ${fit(p.through ?? "-", 22).padEnd(22)}  ${says}${change}`,
      );
    }
    if ((shared || !perPlace) && changes.length > 0)
      for (const c of changes) lines.push(`    -> change ${c}`);
    if (s.since !== undefined && s.since.length > 0) lines.push(...sinceLines(s.since));
    for (const problem of s.problems.slice(0, 3))
      lines.push(`    unreadable: ${problem.split("\n")[0]}`);
  }
  return lines.join("\n");
}

/** How many receipts' sources changed after we read them, and the newest few. */
function sinceLines(since: NonNullable<LayerStatus["since"]>): string[] {
  const shown = since
    .slice(0, 3)
    .map((s) => `${s.id} (retrieved ${s.retrieved}, updated ${s.updated})`);
  const more = since.length > shown.length ? `, and ${since.length - shown.length} more` : "";
  return [
    `    source updated since we retrieved: ${since.length} ${since.length === 1 ? "receipt" : "receipts"}: ${shown.join("; ")}${more}`,
  ];
}

/** "3 stopped and 2 unusable at the source". */
function endedWords(places: readonly PlaceStatus[]): string {
  const count = (state: State) => places.filter((p) => p.state === state).length;
  const parts = (["stopped", "unusable"] as const)
    .filter((k) => count(k) > 0)
    .map((k) => `${count(k)} ${k}`);
  return `${parts.join(" and ")} at the source`;
}

/** Text cut to `width` characters, with an ellipsis when cut. */
const fit = (text: string, width: number) =>
  text.length <= width ? text : `${text.slice(0, width - 1)}…`;

/** "FY2026", or the newest of several ("FY2026" of "FY2025", "FY2026"); by the year in it. */
function newestLabel(labels: readonly string[]): string {
  const year = (l: string) => Number(/(\d{4})/.exec(l)?.[1] ?? 0);
  return [...labels].sort((a, b) => year(a) - year(b)).at(-1) ?? "-";
}

export function statusOf(
  root: string,
  layers: readonly Layer[] = LAYERS,
  today = new Date().toISOString().slice(0, 10),
): LayerStatus[] {
  return layers.map((l) => layerStatus(root, l, today));
}
