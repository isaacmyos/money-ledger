// Rebuilds every finding summary with the stricter method in condition.ts and writes
// pipeline/findings/summaries.json. Rerun run.ts afterwards to update data/findings/.
//   npx tsx pipeline/findings/resummarize.ts [--dump /tmp/findings-verify/all.tsv]
// The dump (outside the repo, since it quotes the auditor) lists each finding's old and new
// summary and how its condition was found, for review.
import { writeFileSync } from "node:fs";
import { formatJson } from "../lib/json.ts";
import { buildSummary, MAX_WORDS, wordCount } from "./condition.ts";
import { fetchAll, type FacData, type GeneralRow } from "./fetch.ts";
import { joinAudits } from "./join.ts";
import { placeAudits } from "./places.ts";
import { readSummaries, SUMMARIES_PATH } from "./summaries.ts";
import { redact, writeRedactions, type RedactionEntry } from "./redact.ts";
import { entryOf, scalarText } from "../../shared/must.ts";
import { isMain } from "../lib/cli.ts";

/** Contact and certifying names in a report's FAC header: never to appear in a summary. */
export function personNames(g: GeneralRow): string[] {
  const fields = [
    "auditee_contact_name",
    "auditee_certify_name",
    "auditor_contact_name",
    "auditor_certify_name",
  ];
  return fields
    .map((f) => scalarText(g[f] ?? "", f).trim())
    .filter((n) => n.length > 4 && /\s/.test(n));
}

async function main(): Promise<void> {
  const dumpAt = process.argv.indexOf("--dump");
  const dump = dumpAt > 0 ? process.argv[dumpAt + 1] : undefined;
  const places = placeAudits();
  const data = (await fetchAll(true)) as FacData;
  const joined = joinAudits(
    data,
    places.flatMap((p) => p.reportIds),
  );
  const general = new Map(data.general.map((g) => [g.report_id, g]));
  const old = readSummaries();
  const out: Record<string, string> = {};
  const rows: string[] = [];
  const redactions: RedactionEntry[] = [];
  const stats = { total: 0, cut: 0, prefixed: 0, bySource: {} as Record<string, number> };
  for (const p of places)
    for (const id of p.reportIds) {
      const names = personNames(entryOf(general, id));
      for (const f of entryOf(joined, id).findings) {
        if (f.text === null) throw new Error(`${f.key}: no finding text`);
        const b = buildSummary(f.text, f, { personNames: names });
        if (wordCount(b.summary) > MAX_WORDS) throw new Error(`${f.key}: too long: ${b.summary}`);
        // No private person or firm in a summary (site review I2: "Jill Geiger Consulting").
        const r = redact(b.summary, names);
        out[f.key] = r.text;
        redactions.push(...r.hits.map((h) => ({ key: f.key, ...h })));
        stats.total++;
        if (b.cut) stats.cut++;
        if (b.prefixed) stats.prefixed++;
        stats.bySource[b.source] = (stats.bySource[b.source] ?? 0) + 1;
        rows.push(
          [
            f.key,
            p.name,
            `${b.source}/${b.how ?? ""}`,
            b.cut ? "cut" : "",
            b.summary,
            old[f.key] ?? "",
          ].join("\t"),
        );
      }
    }
  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(SUMMARIES_PATH, await formatJson(sorted));
  await writeRedactions({ summaries: redactions });
  console.log(`${redactions.length} redactions in summaries`);
  if (dump) writeFileSync(dump, `${rows.join("\n")}\n`);
  console.log(JSON.stringify(stats));
}

if (isMain(import.meta)) await main();
