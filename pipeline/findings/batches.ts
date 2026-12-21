// LEGACY: the first summaries were written by an AI model and were replaced by the extractive method
// (resummarize.ts). Summary work batches, as they were made: the summaries were written in bulk: this script writes compact work files (outside the repo, since they quote the auditor),
// one line per group of near-identical findings, and later imports the written summaries.
//   npx tsx pipeline/findings/batches.ts write [dir]   -> dir/batches/NN.txt and dir/groups.json
//   npx tsx pipeline/findings/batches.ts import [dir]  -> reads dir/out/*.txt ("G0001<TAB>summary",
//     or "<reportId>#<ref><TAB>summary" to correct a single finding)
// Only findings without a summary in summaries.json are queued, so a data refresh adds only new ones.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatJson } from "../lib/json.ts";
import { gist, summarySource } from "./extract.ts";
import { fetchAll, type FacData } from "./fetch.ts";
import { joinAudits, type JoinedFinding } from "./join.ts";
import { placeAudits } from "./places.ts";
import { readSummaries, SUMMARIES_PATH } from "./summaries.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";
import { capture, entryOf, firstOf, itemAt } from "../../shared/must.ts";

const words = (s: string): Set<string> =>
  new Set(
    s
      .toLowerCase()
      .replace(/\d+/g, "")
      .split(/[^a-z]+/)
      .filter((w) => w.length > 3),
  );

const jaccard = (a: Set<string>, b: Set<string>): number => {
  let shared = 0;
  for (const x of a) if (b.has(x)) shared++;
  return shared / (a.size + b.size - shared || 1);
};

function programLabel(f: JoinedFinding): string {
  const first = firstOf(f.programs);
  if (f.programs.length === 1) return `${first.aln} ${first.name}`;
  if (f.clusters.length === 1 && f.programs.length > 3)
    return `${f.clusters[0]} (${f.programs.length} programs)`;
  const more = f.programs.length > 2 ? ` +${f.programs.length - 2}` : "";
  return `${f.programs
    .slice(0, 2)
    .map((p) => `${p.aln} ${p.name}`)
    .join("; ")}${more}`;
}

interface Group {
  id: string;
  keys: string[];
  place: string;
  line: string;
}

async function write(dir: string): Promise<void> {
  const places = placeAudits();
  const joined = joinAudits(
    (await fetchAll(true)) as FacData,
    places.flatMap((p) => p.reportIds),
  );
  const done = readSummaries();
  const groups: Group[] = [];
  for (const p of places) {
    const reps: { alns: string; w: Set<string>; g: Group; ref: string; year: number }[] = [];
    // Oldest audit first, so a repeat finding can join the prior-year finding it cites.
    for (const id of [...p.reportIds].reverse()) {
      const audit = entryOf(joined, id);
      for (const f of audit.findings) {
        if (done[f.key] || f.text === null) continue;
        const alns = `${f.programs.map((x) => x.aln).join(",")}|${f.complianceRequirements}`;
        const w = words(gist(f.text, 1200));
        const hit = reps.find(
          (r) =>
            r.alns === alns &&
            (jaccard(r.w, w) > 0.4 ||
              (r.year < audit.auditYear &&
                f.repeat &&
                f.priorReferenceNumbers.some((x) => x.includes(r.ref)) &&
                jaccard(r.w, w) > 0.25)),
        );
        if (hit) {
          hit.g.keys.push(f.key);
          continue;
        }
        const src = summarySource(f.text);
        const id2 = `G${String(groups.length + 1).padStart(4, "0")}`;
        const head = `${id2}|${programLabel(f).slice(0, 45)}|${f.complianceRequirements}|`;
        const g: Group = {
          id: id2,
          keys: [f.key],
          place: p.name,
          line: `${head}${src.title ? `${src.title.slice(0, 120)} // ` : ""}${src.body.slice(0, src.title ? 150 : 200)}`,
        };
        groups.push(g);
        reps.push({ alns, w, g, ref: f.referenceNumber, year: audit.auditYear });
      }
    }
  }
  mkdirSync(join(dir, "batches"), { recursive: true });
  writeFileSync(
    join(dir, "groups.json"),
    JSON.stringify(groups.map(({ id, keys }) => ({ id, keys }))),
  );
  const SIZE = 150;
  for (let i = 0; i < groups.length; i += SIZE) {
    const slice = groups.slice(i, i + SIZE);
    const text = slice
      .map(
        (g, k) =>
          (k === 0 || itemAt(slice, k - 1).place !== g.place ? `## ${g.place}\n` : "") + g.line,
      )
      .join("\n");
    writeFileSync(
      join(dir, "batches", `${String(i / SIZE + 1).padStart(2, "0")}.txt`),
      `${text}\n`,
    );
  }
  const findings = groups.reduce((n, g) => n + g.keys.length, 0);
  console.log(`${findings} findings to summarize in ${groups.length} groups`);
}

async function importSummaries(dir: string): Promise<void> {
  const groups = readJson(
    join(dir, "groups.json"),
    z.array(z.object({ id: z.string(), keys: z.array(z.string()) })),
  );
  const byId = new Map(groups.map((g) => [g.id, g.keys]));
  const summaries = readSummaries();
  let added = 0;
  for (const file of readdirSync(join(dir, "out")).sort()) {
    for (const line of readFileSync(join(dir, "out", file), "utf8").split("\n")) {
      // A line names a group ("G0001") or, to correct one finding, its key ("<reportId>#<ref>").
      const m = /^(G\d{4}|\d{4}-\d{2}-[A-Z]+-\d{10}#\S+)\t(.+)$/.exec(line.trim());
      if (!m) continue;
      const keys = capture(m, 1).includes("#") ? [capture(m, 1)] : byId.get(capture(m, 1));
      if (!keys) throw new Error(`${file}: unknown group ${m[1]}`);
      for (const k of keys) {
        summaries[k] = capture(m, 2).trim();
        added++;
      }
    }
  }
  const sorted = Object.fromEntries(
    Object.entries(summaries).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(SUMMARIES_PATH, await formatJson(sorted));
  console.log(`imported ${added} finding summaries; ${Object.keys(sorted).length} in total`);
}

const [cmd, dir = "/tmp/findings-work"] = process.argv.slice(2);
if (cmd === "write") await write(dir);
else if (cmd === "import") await importSummaries(dir);
else console.log("usage: batches.ts write|import [dir]");
