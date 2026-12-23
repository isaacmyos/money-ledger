// The change summary: what a refresh changed, in plain words, and where a reviewer should look.
// compare() reads two snapshots of a layer; render() and markdown() write the result.
import type { Layer } from "../layers.ts";
import type { Series, Unit } from "./series.ts";
import type { FileState, Receipt, Snapshot } from "./snapshot.ts";
import { must } from "../../shared/must.ts";
import { updatedSinceRetrieved } from "../../shared/source-updated.ts";

/** A settled period whose value moves more than this share is listed under "Needs a look". */
export const SETTLED_MOVE = 0.01;
/** An output that shrinks by more than this share is listed under "Needs a look". */
export const SHRINK = 0.2;
/** Places listed in full in the terminal; the rest are counted. */
const PLACES_SHOWN = 12;

export interface PeriodChange {
  period: string;
  before: number | null;
  after: number | null;
}

export interface SeriesChange {
  placeId: string;
  label: string;
  unit: Unit;
  changes: readonly PeriodChange[];
}

export interface Changes {
  files: { changed: string[]; added: string[]; removed: string[]; unchanged: number };
  /** `updatedSince`: receipts whose publisher updated the source after we retrieved it. */
  sources: { total: number; added: number; newer: number; updatedSince: number };
  downloads: { total: number; added: number; changedUpstream: number };
  series: SeriesChange[];
  gaps: { added: number; changed: number; removed: number };
  /** Files the run changed outside the layer's declared outputs and receipts. */
  outside: string[];
  /** What a reviewer should open, in words. */
  look: string[];
}

export interface TestResult {
  files: readonly string[];
  passed: number;
  failed: number;
  /** Each skipped test: "tests/capital/pipeline.test.ts: \"rebuilds offline ...\"". */
  skipped: readonly string[];
  seconds: number;
  ok: boolean;
}

/** One layer's refresh, as the command reports it. */
export interface LayerReport {
  layer: Layer;
  /** The commands run, as typed; empty for --check. */
  commands: readonly string[];
  seconds: number;
  outcome: "refreshed" | "checked" | "failed";
  /** Why it failed first, then warnings (a missing tool, --fresh not read yet). */
  notes: readonly string[];
  changes: Changes;
  /** Files that don't pass their schema or break a receipt rule. */
  problems: readonly string[];
  checks: readonly { command: string; ok: boolean }[];
  tests: TestResult | null;
}

const isReceipt = (path: string) =>
  path.startsWith("data/sources/") || path.startsWith("data/raw-manifests/");

export function compare(
  before: Snapshot,
  after: Snapshot,
  labelOf: (id: string) => string,
): Changes {
  const look: string[] = [];
  const files = compareFiles(before.files, after.files, look);
  const series = compareSeries(before.series, after.series, labelOf, look);
  const changedUpstream = correctedUpstream(before.downloads, after.downloads, "download", look);
  // Sources fetched through a manifest were reported as downloads just above.
  const own = (m: ReadonlyMap<string, Receipt>) =>
    new Map([...m].filter(([, r]) => !after.downloads.has(r.url)));
  correctedUpstream(own(before.sources), own(after.sources), "source", look);
  const newer = [...after.sources].filter(([id, r]) => {
    const old = before.sources.get(id);
    return old !== undefined && r.retrieved > old.retrieved;
  }).length;
  const regapped = [...after.gaps].filter(
    ([k, v]) => before.gaps.has(k) && before.gaps.get(k) !== v,
  );
  return {
    files,
    sources: {
      total: after.sources.size,
      added: missingFrom(after.sources, before.sources),
      newer,
      updatedSince: [...after.sources.values()].filter(
        (r) => r.updated !== undefined && updatedSinceRetrieved(r.updated, r.retrieved),
      ).length,
    },
    downloads: {
      total: after.downloads.size,
      added: missingFrom(after.downloads, before.downloads),
      changedUpstream,
    },
    series,
    gaps: {
      added: missingFrom(after.gaps, before.gaps),
      changed: regapped.length,
      removed: missingFrom(before.gaps, after.gaps),
    },
    outside: [],
    look,
  };
}

/**
 * What a run changed, file by file: for `--unchanged`, where a rebuild on unchanged inputs must
 * change nothing (a date taken from the clock, an unstable order, a file written twice).
 */
export function changedFiles({ files, gaps, outside }: Changes): string[] {
  const regapped = gaps.added + gaps.changed + gaps.removed;
  return [
    ...files.changed,
    ...files.added.map((p) => `${p} (new)`),
    ...files.removed.map((p) => `${p} (removed)`),
    ...(regapped > 0 ? [`data/gaps.json (${plural(regapped, "entry", "entries")})`] : []),
    ...outside,
  ];
}

const missingFrom = (m: ReadonlyMap<string, unknown>, other: ReadonlyMap<string, unknown>) =>
  [...m.keys()].filter((k) => !other.has(k)).length;

function compareFiles(
  before: ReadonlyMap<string, FileState>,
  after: ReadonlyMap<string, FileState>,
  look: string[],
): Changes["files"] {
  const out: Changes["files"] = { changed: [], added: [], removed: [], unchanged: 0 };
  for (const [path, now] of after) {
    const was = before.get(path);
    if (was === undefined) out.added.push(path);
    else if (was.sha256 === now.sha256) out.unchanged++;
    else {
      out.changed.push(path);
      if (!isReceipt(path) && now.bytes < was.bytes * (1 - SHRINK))
        look.push(
          `${path} shrank by ${percent(1 - now.bytes / was.bytes)} (${bytes(was.bytes)} to ${bytes(now.bytes)})`,
        );
    }
  }
  for (const path of before.keys())
    if (!after.has(path)) {
      out.removed.push(path);
      if (!isReceipt(path)) look.push(`${path} was removed`);
    }
  return out;
}

function compareSeries(
  before: ReadonlyMap<string, Series>,
  after: ReadonlyMap<string, Series>,
  labelOf: (id: string) => string,
  look: string[],
): SeriesChange[] {
  const out: SeriesChange[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(key);
    const now = after.get(key);
    // Each key came from one of the two maps.
    const s = must(now ?? was, `series ${key}`);
    const changes = periodChanges(was, now);
    if (changes.length === 0) continue;
    out.push({ placeId: s.placeId, label: s.label, unit: s.unit, changes });

    const where = `${labelOf(s.placeId)}, ${s.label}`;
    const newest = Math.max(...(was?.points ?? []).map((p) => p.year));
    for (const c of changes) {
      const old = was?.points.find((p) => p.period === c.period);
      if (c.before !== null && c.after === null) look.push(`${where}: ${c.period} disappeared`);
      // A settled period, other than the newest, should not move: a revision or a misread.
      if (old?.settled !== true || old.year >= newest || c.before === null || c.after === null)
        continue;
      const move = c.before === 0 ? Infinity : (c.after - c.before) / Math.abs(c.before);
      if (Math.abs(move) > SETTLED_MOVE)
        look.push(
          `${where}: ${c.period} moved ${signed(move)}, though it was settled (${format(c.before, s.unit)} to ${format(c.after, s.unit)})`,
        );
    }
    const latestBefore = was?.points.at(-1)?.value ?? 0;
    const latestAfter = now?.points.at(-1)?.value ?? 0;
    if (now?.reviewWhenRising !== undefined && latestAfter > latestBefore)
      look.push(`${where}: ${latestBefore} to ${latestAfter}; ${now.reviewWhenRising}`);
  }
  return out;
}

function periodChanges(was: Series | undefined, now: Series | undefined): PeriodChange[] {
  const before = new Map((was?.points ?? []).map((p) => [p.period, p.value]));
  const after = new Map((now?.points ?? []).map((p) => [p.period, p.value]));
  const points = [...(was?.points ?? []), ...(now?.points ?? [])];
  const years = new Map(points.map((p) => [p.period, p.year]));
  return [...years]
    .sort(([, a], [, b]) => a - b)
    .flatMap(([period]) => {
      const b = before.get(period) ?? null;
      const a = after.get(period) ?? null;
      return a === b ? [] : [{ period, before: b, after: a }];
    });
}

/** Receipts whose file changed while its address didn't: a correction, or a replaced file. */
function correctedUpstream(
  before: ReadonlyMap<string, Receipt>,
  after: ReadonlyMap<string, Receipt>,
  what: string,
  look: string[],
): number {
  let n = 0;
  for (const [id, now] of after) {
    const was = before.get(id);
    if (was === undefined || was.url !== now.url || was.sha256 === null || now.sha256 === null)
      continue;
    if (was.sha256 === now.sha256) continue;
    n++;
    look.push(
      `${what} ${id} changed upstream at the same address (${now.url}): a correction or a replaced file`,
    );
  }
  return n;
}

export function format(value: number, unit: Unit): string {
  if (unit === "dollars")
    return `${value < 0 ? "-" : ""}$${Math.abs(Math.round(value)).toLocaleString("en-US")}`;
  if (unit === "count") return Math.round(value).toLocaleString("en-US");
  return value.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

const percent = (share: number) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
const signed = (share: number) => `${share >= 0 ? "+" : "-"}${percent(Math.abs(share))}`;
const bytes = (n: number) => `${n.toLocaleString("en-US")} bytes`;
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** "14 (2 new, 1 newer)": a total with its parts that aren't zero. */
const counted = (total: number, parts: readonly (readonly [number, string])[]) => {
  const shown = parts.filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`);
  return shown.length === 0 ? String(total) : `${total} (${shown.join(", ")})`;
};
const firstLines = (text: string) => text.split("\n").slice(0, 3).join(" ").replace(/\s+/g, " ");

export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const m = Math.floor(seconds / 60);
  return `${m} min ${Math.round(seconds - m * 60)} s`;
}

/** Every item a reviewer should open, across the layers run; empty when there is none. */
export function needsALook(reports: readonly LayerReport[]): string[] {
  return reports.flatMap((r) => {
    const item = (text: string) => `${r.layer.id}: ${text}`;
    const t = r.tests;
    return [
      ...(r.outcome === "failed" ? [item(`failed: ${r.notes[0] ?? "see its log"}`)] : []),
      ...r.problems.map((p) => item(firstLines(p))),
      ...r.checks.filter((c) => !c.ok).map((c) => item(`${c.command} found its file out of step`)),
      ...(t !== null && !t.ok ? [item(`${plural(t.failed, "test")} failed`)] : []),
      ...r.changes.look.map(item),
      ...(t !== null && r.outcome === "refreshed"
        ? t.skipped.slice(0, 3).map((s) => item(`skipped ${s} (a raw file missing?)`))
        : []),
      ...(t !== null && r.outcome === "refreshed" && t.skipped.length > 3
        ? [item(`and ${t.skipped.length - 3} more skipped tests`)]
        : []),
    ];
  });
}

/** The summary for the terminal. */
export function render(reports: readonly LayerReport[], labelOf: (id: string) => string): string {
  const look = needsALook(reports);
  return [
    ...reports.flatMap((r) => [...layerLines(r, labelOf), ""]),
    "Needs a look",
    ...(look.length === 0 ? ["  - none"] : look.map((l) => `  - ${l}`)),
  ].join("\n");
}

function layerLines(r: LayerReport, labelOf: (id: string) => string): string[] {
  const { files, sources, downloads, gaps } = r.changes;
  const head = r.commands.length > 0 ? r.commands.join(" && ") : "check only";
  const outputs = files.changed.filter((p) => !isReceipt(p));
  const changed =
    outputs.length === 0
      ? "no output changed"
      : `${plural(outputs.length, "changed", "changed")}${outputs.length <= 3 ? ` (${outputs.join(", ")})` : ""}`;
  const parts = [
    [changed, ...(files.added.length > 0 ? [`${files.added.length} new`] : [])]
      .concat(files.removed.length > 0 ? [`${files.removed.length} removed`] : [])
      .join(", "),
  ];
  if (sources.total > 0)
    parts.push(
      `receipts ${counted(sources.total, [
        [sources.added, "new"],
        [sources.newer, "newer"],
        [sources.updatedSince, "source updated since we retrieved"],
      ])}`,
    );
  if (downloads.total > 0)
    parts.push(
      `downloads ${counted(downloads.total, [
        [downloads.added, "new"],
        [downloads.changedUpstream, "changed upstream"],
      ])}`,
    );
  const lines = [
    `${`${r.layer.id}  ${head}`.padEnd(88)}  ${duration(r.seconds)}`,
    ...r.notes.map((n) => `  note     ${n}`),
    `  outputs  ${parts.join("; ")}`,
  ];
  const regapped = gaps.added + gaps.changed + gaps.removed;
  if (regapped > 0)
    lines.push(
      `  gaps     ${counted(regapped, [
        [gaps.added, "added"],
        [gaps.changed, "changed"],
        [gaps.removed, "removed"],
      ])} entries in data/gaps.json`,
    );
  lines.push(...seriesLines(r.changes.series, labelOf));
  for (const c of r.checks)
    lines.push(`  checks   ${c.command}: ${c.ok ? "in step" : "OUT OF STEP"}`);
  if (r.problems.length > 0)
    lines.push(`  schema   ${plural(r.problems.length, "problem")} (below)`);
  else if (r.outcome !== "failed") {
    const checked = files.changed.length + files.added.length + files.unchanged;
    const verb = checked === 1 ? "passes" : "pass";
    lines.push(`  schema   ${plural(checked, "file")} ${verb} (outputs, receipts and manifests)`);
  }
  const t = r.tests;
  if (t !== null) {
    const which = t.files.length <= 3 ? t.files.join(", ") : plural(t.files.length, "file");
    const counts = [
      `${t.passed} passed`,
      t.failed > 0 && `${t.failed} failed`,
      t.skipped.length > 0 && `${t.skipped.length} skipped`,
    ];
    lines.push(
      `  tests    ${which}: ${t.ok ? "passed" : "FAILED"} (${counts.filter(Boolean).join(", ")}) in ${duration(t.seconds)}`,
    );
  }
  return lines;
}

function seriesLines(changes: readonly SeriesChange[], labelOf: (id: string) => string): string[] {
  const out: string[] = [];
  const places = [...new Set(changes.map((c) => c.placeId))];
  for (const placeId of places.slice(0, PLACES_SHOWN)) {
    out.push(`  ${labelOf(placeId)}`);
    for (const s of changes.filter((c) => c.placeId === placeId))
      s.changes.forEach((c, i) => {
        const from = c.before === null ? "new" : format(c.before, s.unit);
        const to = c.after === null ? "removed" : format(c.after, s.unit);
        const move =
          c.before !== null && c.after !== null && c.before !== 0
            ? `   ${signed((c.after - c.before) / Math.abs(c.before))}`
            : "";
        const label = (i === 0 ? s.label : "").padEnd(30);
        out.push(`    ${label} ${c.period.padEnd(24)} ${from.padStart(18)} → ${to}${move}`);
      });
  }
  if (places.length > PLACES_SHOWN)
    out.push(`  ... and ${places.length - PLACES_SHOWN} more places changed`);
  return out;
}

/** The same summary as Markdown, "Needs a look" first, for a pull request or a job summary. */
export function markdown(reports: readonly LayerReport[], labelOf: (id: string) => string): string {
  const look = needsALook(reports);
  const changes = reports.flatMap((r) => [...layerLines(r, labelOf), ""]).join("\n");
  return [
    "## Needs a look",
    "",
    ...(look.length === 0 ? ["None."] : look.map((l) => `- ${l}`)),
    "",
    "## What changed",
    "",
    "```text",
    changes.trimEnd(),
    "```",
    "",
  ].join("\n");
}
