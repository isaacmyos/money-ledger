// Independent check of the AI finding summaries against the official finding text (see
// docs/findings-method.md, "How summaries are made and checked"). Draws a stratified random sample with a fixed seed and writes
// review sheets outside the repo, since they quote the auditor's full text.
//   npx tsx pipeline/findings/verify.ts sample <seed> <name> [scale] [dir]
//     -> dir/<name>.txt (one block per finding) and pipeline/findings/verification/<name>.json
//        (the sampled keys and strata; grades are filled in by the reviewer)
//   npx tsx pipeline/findings/verify.ts sample-uniform <seed> <name> <n> [dir]
//     -> the same, for exactly n findings drawn from all of them without strata
//   npx tsx pipeline/findings/verify.ts tally <name>   -> grade counts and rates
//   npx tsx pipeline/findings/verify.ts grade <name> <tsv>   -> records "<n>\t<grade>\t<note>" lines
// Strata cover every place type (states, DC, cities), the three places with the most findings
// (Montana, Illinois, Washington), material weaknesses and questioned costs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatJson } from "../lib/json.ts";
import { fetchAll, type FacData } from "./fetch.ts";
import { joinAudits, type JoinedFinding } from "./join.ts";
import { placeAudits, type PlaceAudits } from "./places.ts";
import { readSummaries } from "./summaries.ts";
import { z } from "zod";
import { readJson, readJsonKeepingKeys } from "../../shared/read-json.ts";
import { entryOf, itemAt, must } from "../../shared/must.ts";

export const VERIFY_DIR = join(import.meta.dirname, "verification");

/** Mulberry32: a small seeded PRNG, so the sample can be drawn again from the recorded seed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The first n items of a seeded Fisher-Yates shuffle. */
function draw<T>(items: T[], n: number, rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [itemAt(a, j), itemAt(a, i)];
  }
  return a.slice(0, n);
}

interface Row {
  place: PlaceAudits;
  f: JoinedFinding;
}

/** Strata and how many to draw from each; a finding falls in the first stratum that takes it. */
const STRATA: { id: string; n: number; take: (r: Row) => boolean }[] = [
  { id: "Montana", n: 20, take: (r) => r.place.placeId === "30" },
  { id: "Illinois", n: 20, take: (r) => r.place.placeId === "17" },
  { id: "Washington", n: 20, take: (r) => r.place.placeId === "53" },
  { id: "DC", n: 8, take: (r) => r.place.placeId === "11" },
  { id: "cities", n: 40, take: (r) => r.place.kind === "city" },
  { id: "other states, questioned costs", n: 34, take: (r) => r.f.questionedCosts },
  { id: "other states, material weakness", n: 34, take: (r) => r.f.materialWeakness },
  { id: "other states, the rest", n: 34, take: () => true },
];

const gradeSchema = z.enum(["accurate", "minor", "wrong"]);
const sampleEntry = z.object({
  key: z.string(),
  place: z.string(),
  stratum: z.string(),
  /** The summary as graded. */
  summary: z.string(),
  grade: gradeSchema.nullable(),
  note: z.string(),
});
export type SampleEntry = z.infer<typeof sampleEntry>;
const sampleFile = z.looseObject({ entries: z.array(sampleEntry) });

async function rows(): Promise<Row[]> {
  const places = placeAudits();
  const joined = joinAudits(
    (await fetchAll(true)) as FacData,
    places.flatMap((p) => p.reportIds),
  );
  return places.flatMap((place) =>
    place.reportIds.flatMap((id) => entryOf(joined, id).findings.map((f) => ({ place, f }))),
  );
}

/**
 * Draw by strata (scaled), or, with `uniform`, exactly that many findings from all of them with
 * no strata (each still labeled with the stratum it would fall in).
 */
async function sample(
  seed: number,
  name: string,
  dir: string,
  scale: number,
  uniform?: number,
): Promise<void> {
  const all = await rows();
  const rand = rng(seed);
  // The last stratum takes every row, so each row has one.
  const stratumOf = (r: Row): string =>
    must(
      STRATA.find((s) => s.take(r)),
      "a stratum",
    ).id;
  const picked: { r: Row; stratum: string }[] = [];
  if (uniform !== undefined) {
    for (const r of draw(all, uniform, rand)) picked.push({ r, stratum: stratumOf(r) });
  } else {
    const left = new Set(all);
    for (const s of STRATA) {
      const pool = [...left].filter(s.take);
      for (const r of pool) left.delete(r);
      for (const r of draw(pool, Math.round(s.n * scale), rand)) picked.push({ r, stratum: s.id });
    }
  }
  const summaries = readSummaries();
  mkdirSync(dir, { recursive: true });
  const sheet = picked.map(({ r, stratum }, i) => {
    const f = r.f;
    const flags = [
      f.materialWeakness && "MW",
      f.significantDeficiency && "SD",
      f.questionedCosts && "QC",
      f.repeat && "repeat",
    ].filter(Boolean);
    return [
      `===== ${i + 1}. ${f.key} | ${r.place.name} | ${stratum} | ${flags.join(",")}`,
      `PROGRAMS: ${f.programs.map((p) => `${p.aln} ${p.name}`).join("; ")}`,
      `REQ: ${f.complianceRequirements}`,
      `SUMMARY: ${summaries[f.key]}`,
      `TEXT:\n${(f.text ?? "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n")}`,
    ].join("\n");
  });
  writeFileSync(join(dir, `${name}.txt`), `${sheet.join("\n\n")}\n`);
  mkdirSync(VERIFY_DIR, { recursive: true });
  const out = join(VERIFY_DIR, `${name}.json`);
  const prior = existsSync(out)
    ? new Map(readJson(out, sampleFile).entries.map((e) => [e.key, e]))
    : new Map<string, SampleEntry>();
  const entries: SampleEntry[] = picked.map(({ r, stratum }) => ({
    key: r.f.key,
    place: r.place.name,
    stratum,
    summary: summaries[r.f.key] ?? "",
    // A grade carries over only while the summary it graded is unchanged.
    grade:
      prior.get(r.f.key)?.summary === summaries[r.f.key] ? entryOf(prior, r.f.key).grade : null,
    note: prior.get(r.f.key)?.summary === summaries[r.f.key] ? entryOf(prior, r.f.key).note : "",
  }));
  const how = uniform === undefined ? { scale } : { uniform };
  writeFileSync(out, await formatJson({ seed, prng: "mulberry32", ...how, entries }));
  console.log(`${picked.length} findings sampled with seed ${seed} -> ${join(dir, `${name}.txt`)}`);
  for (const s of STRATA)
    console.log(`  ${s.id}: ${picked.filter((p) => p.stratum === s.id).length}`);
  console.log(
    `  material weaknesses ${picked.filter((p) => p.r.f.materialWeakness).length}, questioned costs ${picked.filter((p) => p.r.f.questionedCosts).length}`,
  );
}

function tally(name: string): void {
  const { entries } = readJson(join(VERIFY_DIR, `${name}.json`), sampleFile);
  const by = (es: SampleEntry[]): string => {
    const n = (g: string): number => es.filter((e) => e.grade === g).length;
    const pct = (x: number): string => `${((100 * x) / es.length).toFixed(1)}%`;
    return `n=${es.length} accurate ${n("accurate")} minor ${n("minor")} (${pct(n("minor"))}) wrong ${n("wrong")} (${pct(n("wrong"))}) ungraded ${es.filter((e) => !e.grade).length}`;
  };
  console.log(`all: ${by(entries)}`);
  for (const s of [...new Set(entries.map((e) => e.stratum))])
    console.log(`  ${s}: ${by(entries.filter((e) => e.stratum === s))}`);
}

/**
 * Record the reviewer's grades: a TSV of "<sheet number>\t<grade>\t<note>" lines. A final
 * "*\t<grade>" line grades every finding not listed.
 */
async function grade(name: string, tsv: string): Promise<void> {
  const out = join(VERIFY_DIR, `${name}.json`);
  const data = readJsonKeepingKeys(out, sampleFile);
  const listed = new Set<number>();
  for (const line of readFileSync(tsv, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const [n, g, note = ""] = line.split("\t");
    const grade = gradeSchema.safeParse(g);
    if (!grade.success) throw new Error(`bad grade line: ${line}`);
    const targets =
      n === "*" ? data.entries.filter((_, i) => !listed.has(i)) : [data.entries[Number(n) - 1]];
    if (n !== "*") listed.add(Number(n) - 1);
    for (const e of targets) {
      if (!e) throw new Error(`bad grade line: ${line}`);
      e.grade = grade.data;
      e.note = n === "*" ? "" : note.trim();
    }
  }
  writeFileSync(out, await formatJson(data));
  tally(name);
}

const [cmd, a, b, scale = "1", dir = "/tmp/findings-verify"] = process.argv.slice(2);
const name = (arg: string | undefined) => must(arg, "the sample's name (usage below)");
if (cmd === "sample") await sample(Number(a), name(b), dir, Number(scale));
else if (cmd === "sample-uniform") await sample(Number(a), name(b), dir, 1, Number(scale));
else if (cmd === "tally") tally(name(a));
else if (cmd === "grade") await grade(name(a), must(b, "the grades file (usage below)"));
else
  console.log(
    "usage: verify.ts sample <seed> <name> [scale] [dir] | sample-uniform <seed> <name> <n> [dir] | tally <name> | grade <name> <tsv>",
  );
