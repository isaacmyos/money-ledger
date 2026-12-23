// The one command for refreshing data: `npm run refresh -- <command>`. See docs/REFRESH.md.
//
//   list [<layer>]                 every dataset: group, who runs it, places, last retrieved
//   status [<layer>...] [--all]    what is due, with the file and setting to change
//   <layer>... [options]           refresh: run, validate, check, test, and summarize the change
//   group:<name> [options]         the datasets the scheduled workflow runs in that group
//   all --check | all --offline    every dataset, from the committed files or the cache
//   docs [--check]                 rewrite (or verify) the generated parts of docs/REFRESH.md and
//                                  .github/workflows/refresh.yml
//   plan [--schedule <cron>] [--group <name>]   the workflow's targets, as JSON
//   dates [<dataset>...] [--cache | --offline] [--no-heads]
//                                  when each publisher last updated what our receipts point to,
//                                  and its page: portal metadata, Last-Modified, printed dates
//                                  (docs/source-dates.md); rewrites data/sources/ where it changed
//
// Options for a refresh:
//   --place <place>   one place (repeatable): an id, a slug or folder, a postal code or a name
//   --offline         rebuild from the cache; never touch the network
//   --fresh           fetch cached answers again (ML_FETCH_MODE=fresh)
//   --check           run no pipeline: validate the files, run the checks and the tests
//   --only            don't also rebuild the derived datasets that read these
//   --no-tests        skip the tests (validation and checks still run)
//   --unchanged       fail if a run changed any file: a rebuild on unchanged inputs must be a
//                     no-op (`all --offline --no-tests --unchanged` checks every cached layer)
//   --plan            print what would run, and stop
//   --summary <file>  also write the summary as Markdown (for a pull request)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { LAYERS, layerById, type Layer } from "../layers.ts";
import { checkDates, renderDates } from "./dates.ts";
import { writeDocs } from "./docs.ts";
import type { FetchMode } from "../lib/fetch/mode.ts";
import { folderOf, loadPlaces, placeLabel, resolvePlace, type Place } from "../lib/places.ts";
import {
  builtPlaces,
  commandLine,
  invocations,
  layersOf,
  orderLayers,
  scheduledTargets,
  type Invocation,
} from "./plan.ts";
import { refreshLayer, testFiles } from "./run.ts";
import { receiptFiles, takeSnapshot } from "./snapshot.ts";
import { renderStatus, runsWords, statusOf } from "./status.ts";
import { changedFiles, markdown, needsALook, render, type LayerReport } from "./summary.ts";
import { itemAt } from "../../shared/must.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const LOG_DIR = join(ROOT, ".refresh", "logs");
const print = (line: string) => console.log(line);

const OPTIONS = {
  place: { type: "string", multiple: true },
  offline: { type: "boolean" },
  fresh: { type: "boolean" },
  check: { type: "boolean" },
  only: { type: "boolean" },
  "no-tests": { type: "boolean" },
  unchanged: { type: "boolean" },
  plan: { type: "boolean" },
  summary: { type: "string" },
  all: { type: "boolean" },
  schedule: { type: "string" },
  group: { type: "string" },
  cache: { type: "boolean" },
  "no-heads": { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

type Flags = ReturnType<
  typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>
>["values"];

async function main(argv: readonly string[]): Promise<number> {
  const { values: flags, positionals } = parseArgs({
    args: [...argv],
    options: OPTIONS,
    allowPositionals: true,
  });
  const [command, ...rest] = positionals;
  if (flags.help === true || command === undefined || command === "help") {
    print(usage());
    return command === undefined && flags.help !== true ? 1 : 0;
  }
  const places = loadPlaces(ROOT);
  const labelOf = (id: string) => placeLabel(places, id);
  switch (command) {
    case "list":
      print(
        rest.length === 0
          ? listAll()
          : rest.map((id) => listOne(mustLayer(id), labelOf)).join("\n\n"),
      );
      return 0;
    case "status": {
      const layers = rest.length === 0 ? LAYERS : rest.map(mustLayer);
      print(renderStatus(statusOf(ROOT, layers), labelOf, flags.all === true || rest.length > 0));
      return 0;
    }
    case "docs": {
      const stale = await writeDocs(ROOT, flags.check === true);
      if (flags.check === true) {
        for (const path of stale)
          print(`${path} is out of step with pipeline/layers.ts: run npm run refresh -- docs`);
        return stale.length === 0 ? 0 : 1;
      }
      print(stale.length === 0 ? "Already in step." : `Rewrote ${stale.join(" and ")}.`);
      return 0;
    }
    case "plan":
      print(JSON.stringify({ targets: scheduledTargets(flags.schedule, flags.group) }));
      return 0;
    case "dates": {
      // A check asks the portals and servers again unless told to reuse what it cached.
      process.env.ML_FETCH_MODE =
        flags.offline === true ? "offline" : flags.cache === true ? "cache" : "fresh";
      const report = await checkDates({
        root: ROOT,
        datasets: rest,
        offline: flags.offline === true,
        heads: flags["no-heads"] !== true,
        today: new Date().toISOString().slice(0, 10),
        log: print,
      });
      print(`\n${renderDates(report)}`);
      return 0;
    }
    default:
      return refresh([command, ...rest], flags, places, labelOf);
  }
}

async function refresh(
  targets: readonly string[],
  flags: Flags,
  directory: readonly Place[],
  labelOf: (id: string) => string,
): Promise<number> {
  const mode: FetchMode =
    flags.offline === true ? "offline" : flags.fresh === true ? "fresh" : "cache";
  const checkOnly = flags.check === true;
  if (targets.includes("all") && !checkOnly && mode !== "offline")
    throw new Error(
      "`all` runs every pipeline: use it with --check or --offline, or name the datasets",
    );
  if (flags.offline === true && flags.fresh === true)
    throw new Error("--offline and --fresh contradict each other");

  const named = [...new Map(targets.flatMap(layersOf).map((l) => [l.id, l])).values()];
  const steps = orderLayers(named, flags.only === true).map(({ layer, reason }) => {
    const ids = (flags.place ?? []).map((p) => resolvePlace(directory, p));
    // A derived layer that can't take the places rebuilds whole; one that can takes the same ones.
    const places = reason !== undefined && layer.run?.place === undefined ? [] : ids;
    const calls = checkOnly ? [] : invocations(ROOT, layer, places, mode === "offline");
    return { layer, places, calls, reason };
  });

  if (flags.plan === true) {
    for (const s of steps) print(planLines(s, checkOnly, flags["no-tests"] !== true).join("\n"));
    return 0;
  }

  const reports: LayerReport[] = [];
  for (const s of steps) {
    const blocked = s.layer.after?.find((a) =>
      reports.some((r) => r.layer.id === a && r.outcome === "failed"),
    );
    print(
      `\n== ${s.layer.id}: ${s.layer.title}${s.places.length > 0 ? `, ${s.places.map(labelOf).join("; ")}` : ""}${s.reason === undefined ? "" : ` (${s.reason})`}`,
    );
    if (blocked !== undefined) {
      print(`   skipped: ${blocked} failed, and ${s.layer.id} reads it`);
      continue;
    }
    reports.push(
      await refreshLayer(s.layer, s.places, s.calls, {
        root: ROOT,
        mode,
        checkOnly,
        tests: flags["no-tests"] !== true,
        logDir: LOG_DIR,
        print,
        labelOf,
      }),
    );
  }

  print(`\n${render(reports, labelOf)}`);
  if (flags.summary !== undefined) {
    const path = resolve(flags.summary);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, markdown(reports, labelOf));
  }
  const changed = (r: LayerReport) => (flags.unchanged === true ? changedFiles(r.changes) : []);
  for (const r of reports.filter((x) => changed(x).length > 0))
    print(`\n${r.layer.id} changed what it rebuilt:\n  ${changed(r).join("\n  ")}`);
  const failed = reports.filter(
    (r) =>
      r.outcome === "failed" ||
      r.problems.length > 0 ||
      r.checks.some((c) => !c.ok) ||
      (r.tests !== null && !r.tests.ok) ||
      changed(r).length > 0,
  );
  if (failed.length > 0)
    print(`\nFailed: ${failed.map((r) => r.layer.id).join(", ")}. Logs: ${LOG_DIR}/`);
  else if (needsALook(reports).length === 0) print("\nAll passed; nothing needs a look.");
  return failed.length === 0 ? 0 : 1;
}

function planLines(
  s: {
    layer: Layer;
    places: readonly string[];
    calls: readonly Invocation[];
    reason?: string | undefined;
  },
  checkOnly: boolean,
  tests: boolean,
): string[] {
  const lines = [`${s.layer.id}${s.reason === undefined ? "" : ` (${s.reason})`}`];
  if (!checkOnly && s.layer.run === undefined) lines.push("  nothing to run: checked only");
  for (const c of s.calls) lines.push(`  run    ${commandLine(c)}`);
  lines.push(
    `  check  every file in ${s.layer.outputs.map((o) => o.glob).join(", ") || "(no outputs)"} against its schema, and the receipts`,
  );
  for (const c of s.layer.checks ?? [])
    lines.push(`  check  ${[c.script, ...(c.args ?? [])].join(" ")}`);
  if (tests) {
    const files = testFiles(ROOT, s.layer, s.places);
    lines.push(`  test   ${files.length <= 4 ? files.join(" ") : `${files.length} files`}`);
  }
  return lines;
}

function mustLayer(id: string): Layer {
  const layer = layerById(id);
  if (layer === undefined)
    throw new Error(`No dataset "${id}". \`npm run refresh -- list\` shows them all.`);
  return layer;
}

function listAll(): string {
  const widths = [22, 10, 24, 8, 11];
  const row = (cells: readonly string[]) =>
    cells
      .map((c, i) => (i < widths.length ? c.padEnd(itemAt(widths, i)) : c))
      .join("  ")
      .trimEnd();
  const lines = [row(["Dataset", "Group", "Runs", "Places", "Retrieved", "What"])];
  for (const l of LAYERS) {
    const snap = l.receipts === undefined ? null : takeSnapshotReceipts(l);
    const n = builtPlaces(ROOT, l).length;
    lines.push(row([l.id, l.group, runsWords(l), n === 0 ? "-" : String(n), snap ?? "-", l.title]));
  }
  return lines.join("\n");
}

/** The newest retrieval date in a layer's receipts, without reading its outputs. */
function takeSnapshotReceipts(layer: Layer): string | null {
  const receipts = receiptFiles(ROOT, layer);
  if (receipts.sources.length + receipts.manifests.length === 0) return null;
  const snap = takeSnapshot(ROOT, { ...layer, outputs: [], gaps: [] });
  return (
    [...snap.sources.values(), ...snap.downloads.values()]
      .map((r) => r.retrieved)
      .sort()
      .at(-1) ?? null
  );
}

function listOne(layer: Layer, labelOf: (id: string) => string): string {
  const ids = builtPlaces(ROOT, layer);
  return [
    `${layer.id}: ${layer.title} (${layer.group}; ${runsWords(layer)})`,
    ...(layer.why === undefined ? [] : [`  why: ${layer.why}`]),
    ...(layer.run === undefined ? [] : [`  runs: ${layer.run.script}`]),
    `  places (${ids.length}):${ids.length === 0 ? " national" : ""}`,
    ...ids.map((id) => {
      const folder = layer.run?.place === "folder" ? folderOf(ROOT, id) : undefined;
      return `    ${labelOf(id)}${folder === undefined ? "" : `  (folder ${folder})`}`;
    }),
    ...(layer.knobs ?? []).map((k) => `  setting: ${k.name} in ${k.file}: ${k.says}`),
    `  method: ${layer.method}`,
  ].join("\n");
}

function usage(): string {
  return `Refresh the site's data. docs/REFRESH.md says when and how.

  npm run refresh -- status                    what is due, and which setting to change
  npm run refresh -- <dataset> [options]       refresh one dataset and summarize the change
  npm run refresh -- list [<dataset>]          every dataset, or one in detail

  --place <place>   one place, repeatable: 4805000, tx/austin, tx-austin, MN, Austin
  --offline         rebuild from the cache          --fresh     fetch cached answers again
  --check           validate, check and test only   --only      skip the derived datasets
  --no-tests        skip the tests                  --plan      show what would run
  --unchanged       fail if the run changed any file (a rebuild of unchanged inputs)
  --summary <file>  also write the summary as Markdown

  Also: group:<name>, all --check, docs [--check], plan --schedule <cron>.
  Datasets: ${LAYERS.map((l) => l.id).join(", ")}`;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
