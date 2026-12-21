// Runs one layer's refresh: snapshot, the layer's own scripts, validation, its --check commands,
// its tests, and the comparison the change summary prints. A failing step is reported, never
// hidden: the report says what failed and the layers after it still run.
import { spawn, spawnSync } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  type WriteStream,
} from "node:fs";
import { join, matchesGlob, relative } from "node:path";
import { z } from "zod";
import { SHARED_OUTPUTS, SHARED_TESTS, type Layer, type Need } from "../layers.ts";
import { parseJsonText } from "../../shared/read-json.ts";
import { FETCH_MODE_ENV, fetchModeEnv, type FetchMode } from "../lib/fetch/mode.ts";
import { commandLine, type Invocation } from "./plan.ts";
import { expand, hashFile, readOutput, takeSnapshot } from "./snapshot.ts";
import { compare, type LayerReport, type TestResult } from "./summary.ts";
import { folderOf } from "../lib/places.ts";
import { must } from "../../shared/must.ts";

/**
 * Set for the tests run after a layer's pipeline: its raw-file reconciliation tests run then, and
 * otherwise only with `npm run test:raw` (tests/support/raw-paths.ts reads it).
 */
const RAW_TESTS_ENV = "ML_RAW_TESTS";

export interface RunOptions {
  root: string;
  mode: FetchMode;
  /** Validate, check and test only: run no pipeline. */
  checkOnly: boolean;
  tests: boolean;
  /** Where each layer's log goes: <logDir>/<layer>.log. */
  logDir: string;
  /** The terminal. */
  print: (line: string) => void;
  labelOf: (id: string) => string;
}

export async function refreshLayer(
  layer: Layer,
  places: readonly string[],
  calls: readonly Invocation[],
  opts: RunOptions,
): Promise<LayerReport> {
  const started = performance.now();
  const notes: string[] = [];
  const runs = !opts.checkOnly && calls.length > 0;
  mkdirSync(opts.logDir, { recursive: true });
  const logPath = join(opts.logDir, `${layer.id}.log`);
  const log = createWriteStream(logPath);
  try {
    if (layer.paused !== undefined) notes.push(`paused: ${layer.paused}`);
    if (runs) notes.push(...preflight(layer, opts.mode));
    const dirtyBefore = runs ? dirtyFiles(opts.root) : new Map<string, string>();
    const before = runs ? takeSnapshot(opts.root, layer, places) : null;

    let failed = false;
    for (const call of runs ? calls : []) {
      opts.print(`$ ${commandLine(call)}`);
      const env = fetchModeEnv(opts.mode, layer.maxAgeDays);
      const code = await stream(opts.root, call, log, opts.print, env);
      if (code !== 0) {
        failed = true;
        notes.unshift(`${commandLine(call)} exited with ${code}; the log is ${logPath}`);
        break;
      }
    }

    const after = takeSnapshot(opts.root, layer, places);
    const problems = [...after.problems, ...(runs ? sharedProblems(opts.root, dirtyBefore) : [])];
    const outside = runs ? writtenOutside(opts.root, layer, dirtyBefore) : [];

    const checks = [];
    for (const check of failed ? [] : (layer.checks ?? [])) {
      const call = { script: check.script, args: check.args ?? [] };
      opts.print(`$ ${commandLine(call)}`);
      // In the run's fetch mode, so an --offline refresh checks offline; without a maximum age, so
      // a check reads what the run cached instead of fetching an answer again.
      checks.push({
        command: commandLine(call).replace(/^npx tsx /, ""),
        ok: (await stream(opts.root, call, log, opts.print, fetchModeEnv(opts.mode))) === 0,
      });
    }

    const tests = opts.tests && !failed ? await runTests(layer, places, runs, opts, log) : null;
    const changes = compare(before ?? after, after, opts.labelOf);
    changes.outside.push(...outside);
    changes.look.push(...outside.map((p) => `${p} changed, outside the layer's declared outputs`));
    return {
      layer,
      commands: runs ? calls.map(commandLine) : [],
      seconds: (performance.now() - started) / 1000,
      outcome: failed ? "failed" : runs ? "refreshed" : "checked",
      notes,
      changes,
      problems,
      checks,
      tests,
    };
  } finally {
    log.end();
  }
}

/** Warnings before a run: a missing tool, the public FAC key, --fresh that a layer can't honour yet. */
function preflight(layer: Layer, mode: FetchMode): string[] {
  const notes: string[] = [];
  const has = (cmd: string, args: string[]) =>
    spawnSync(cmd, args, { stdio: "ignore" }).status === 0;
  const checks: Record<Need, () => boolean> = {
    pdftotext: () => has("pdftotext", ["-v"]),
    unzip: () => has("unzip", ["-v"]),
    python3: () => has("python3", ["--version"]),
    pdfplumber: () => has("python3", ["-I", "-c", "import pdfplumber"]),
    FAC_API_KEY: () => (process.env.FAC_API_KEY ?? "") !== "",
  };
  for (const need of layer.needs ?? [])
    if (!checks[need]())
      notes.push(
        need === "FAC_API_KEY"
          ? "FAC_API_KEY is not set: the public DEMO_KEY allows about ten requests an hour"
          : `${need} is not installed (docs/REFRESH.md, "Before the first refresh")`,
      );
  if (mode === "fresh" && layer.fetchModes !== true)
    notes.push(
      `--fresh: ${layer.id} doesn't read ${FETCH_MODE_ENV} yet, so cached answers are reused${layer.raw === undefined ? "" : `; delete ${layer.raw.join(", ")} to fetch them again`}`,
    );
  return notes;
}

/** Runs a script with the repository's tsx, its output to the terminal and the layer's log. */
function stream(
  root: string,
  call: Invocation,
  log: WriteStream,
  print: (line: string) => void,
  env: Record<string, string>,
): Promise<number> {
  log.write(`\n$ ${commandLine(call)}\n`);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", call.script, ...call.args], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const forward = (chunk: Buffer) => {
      log.write(chunk);
      for (const line of chunk.toString("utf8").replace(/\n$/, "").split("\n"))
        print(`  | ${line}`);
    };
    child.stdout.on("data", forward);
    child.stderr.on("data", forward);
    child.on("close", (code) => resolve(code ?? 1));
    child.on("error", (error) => {
      log.write(`${error.message}\n`);
      resolve(1);
    });
  });
}

const vitestJson = z.looseObject({
  numPassedTests: z.number(),
  numFailedTests: z.number(),
  success: z.boolean(),
  testResults: z.array(
    z.looseObject({
      name: z.string(),
      assertionResults: z.array(z.looseObject({ title: z.string(), status: z.string() })),
    }),
  ),
});

/** The layer's tests (one place's, when places are given), with the shared receipt tests. */
export function testFiles(root: string, layer: Layer, places: readonly string[]): string[] {
  const globs =
    places.length > 0 && layer.placeTests !== undefined
      ? places.flatMap((id) => must(layer.placeTests, "layer.placeTests")(id, folderOf(root, id)))
      : layer.tests;
  return expand(root, [...globs, ...SHARED_TESTS]);
}

async function runTests(
  layer: Layer,
  places: readonly string[],
  raw: boolean,
  opts: RunOptions,
  log: WriteStream,
): Promise<TestResult | null> {
  const files = testFiles(opts.root, layer, places);
  if (files.length === 0) return null;
  const report = join(opts.logDir, `${layer.id}.tests.json`);
  rmSync(report, { force: true });
  const call = {
    script: "node_modules/vitest/vitest.mjs",
    args: ["run", "--reporter=dot", "--reporter=json", `--outputFile.json=${report}`, ...files],
  };
  const started = performance.now();
  log.write(`\n$ vitest ${call.args.join(" ")}\n`);
  opts.print(`$ vitest run ${files.length <= 4 ? files.join(" ") : `(${files.length} files)`}`);
  const code = await new Promise<number>((resolve) => {
    const child = spawn(process.execPath, [call.script, ...call.args], {
      cwd: opts.root,
      env: { ...process.env, ...(raw ? { [RAW_TESTS_ENV]: "1" } : {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (c: Buffer) => log.write(c));
    child.stderr.on("data", (c: Buffer) => log.write(c));
    child.on("close", (c) => resolve(c ?? 1));
  });
  const seconds = (performance.now() - started) / 1000;
  const shown = files.filter((f) => !SHARED_TESTS.includes(f));
  if (!existsSync(report))
    return { files: shown, passed: 0, failed: 1, skipped: [], seconds, ok: false };
  const r = vitestJson.parse(parseJsonText(readFileSync(report, "utf8"), report));
  const skipped = r.testResults.flatMap((f) =>
    f.assertionResults
      .filter((a) => a.status === "skipped" || a.status === "pending" || a.status === "todo")
      .map((a) => `${relative(opts.root, f.name)}: "${a.title}"`),
  );
  return {
    files: shown,
    passed: r.numPassedTests,
    failed: r.numFailedTests,
    skipped,
    seconds,
    ok: code === 0 && r.success,
  };
}

/** Files git sees as changed or new (data/raw/ is ignored), each with its hash. */
function dirtyFiles(root: string): Map<string, string> {
  const out = spawnSync("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const files = new Map<string, string>();
  if (out.status !== 0) return files;
  for (const entry of out.stdout.split("\0")) {
    const path = entry.slice(3);
    if (entry.length > 3 && existsSync(join(root, path)))
      files.set(path, hashFile(join(root, path)).sha256);
    else if (entry.length > 3) files.set(path, "deleted");
  }
  return files;
}

/** Files this run changed: newly dirty, or dirty before and changed again. */
function changedSince(root: string, before: ReadonlyMap<string, string>): string[] {
  return [...dirtyFiles(root)]
    .filter(([path, hash]) => before.get(path) !== hash)
    .map(([path]) => path);
}

function writtenOutside(root: string, layer: Layer, before: ReadonlyMap<string, string>): string[] {
  const own = [
    ...layer.outputs.map((o) => o.glob),
    ...(layer.receipts?.sources ?? []),
    ...(layer.receipts?.manifests ?? []),
    ...SHARED_OUTPUTS.map((o) => o.glob),
    ".refresh/**",
  ];
  return changedSince(root, before).filter((p) => !own.some((g) => matchesGlob(p, g)));
}

/** data/gaps.json and data/inventory/, which several layers write: checked when they changed. */
function sharedProblems(root: string, before: ReadonlyMap<string, string>): string[] {
  const changed = changedSince(root, before);
  const problems: string[] = [];
  for (const output of SHARED_OUTPUTS)
    for (const path of changed.filter(
      (p) => matchesGlob(p, output.glob) && existsSync(join(root, p)),
    ))
      try {
        readOutput(root, path, output);
      } catch (error) {
        problems.push(error instanceof Error ? error.message : String(error));
      }
  return problems;
}
