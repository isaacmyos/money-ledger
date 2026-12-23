// Writes data/subrecipients/<placeId>.json for every state, DC and city: the single audits of the
// organizations each government passed federal money to, by audit year, from the Federal Audit
// Clearinghouse. Also data/sources/findings-subrecipients.json and the review report
// docs/findings-subrecipients-report.md (every name that starts like a place's but wasn't matched).
//
//   NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/subrecipients/run.ts [--offline] [--year 2025]...
import { mkdirSync, writeFileSync } from "node:fs";
import { join, basename } from "node:path";
import type { Source } from "../../../schema/types.ts";
import { type SubrecipientYear, validateSubrecipientsFile } from "../../../schema/subrecipients.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { ROOT } from "../fac-api.ts";
import { placeAudits } from "../places.ts";
import { aggregateYear, type Unmatched } from "./aggregate.ts";
import { fetchYear, readSubManifest, WORKER, YEARS } from "./fetch.ts";
import { matcher, readAliases } from "./match.ts";
import { targets } from "./targets.ts";
import { yearArgs, isMain } from "../../lib/cli.ts";
import { entryOf, lastOf } from "../../../shared/must.ts";
import { stampReceipts } from "../../lib/receipt-stamp.ts";

const OUT_DIR = join(ROOT, "data/subrecipients");
const SOURCES = join(ROOT, `data/sources/${WORKER}.json`);
const REPORT = join(ROOT, "docs/findings-subrecipients-report.md");
/** Names filed for at least this many subrecipient reports are listed; the rest are counted. */
const REPORT_MIN = 3;

export function sourcesFromManifest(): Source[] {
  return readSubManifest()
    .entries.filter((e) => !e.path.includes("spotcheck"))
    .map((e) => ({
      id: `${WORKER}-${basename(e.path, ".json")}`,
      name: "Federal Audit Clearinghouse, single audit data (api.fac.gov)",
      // A keyed API call is no receipt a reader can open, so the source links FAC's public search;
      // the exact request URL and its sha256 are in the manifest.
      dataset: `${e.label}: ${e.url.split("?")[0]}, request and sha256 in data/raw-manifests/${WORKER}.json`,
      url: "https://app.fac.gov/dissemination/search/",
      coversYear: Number(/audit year (\d{4})/.exec(e.label)?.[1] ?? 2025),
      retrieved: e.retrieved,
      sha256: e.sha256,
      terms: "Public domain (US government work)",
    }));
}

const emptyYear = (auditYear: number): SubrecipientYear => ({
  auditYear,
  subrecipients: 0,
  withFindings: 0,
  counts: {
    findings: 0,
    materialWeaknesses: 0,
    significantDeficiencies: 0,
    questionedCosts: 0,
    repeatFindings: 0,
  },
  largest: [],
  notListed: 0,
  byPassThrough: [],
  otherNames: 0,
});

function reviewReport(
  years: number[],
  unmatched: Map<number, Unmatched[]>,
  how: Map<number, Record<string, number>>,
): string {
  const all = targets();
  const lines = [
    "# Subrecipient pass-through names: review report",
    "",
    'Written by `pipeline/findings/subrecipients/run.ts`; do not edit by hand. For each audit year, every pass-through name FAC holds that starts with a covered government\'s name (or "city of" and a city\'s name) but that neither the normalization nor `pipeline/findings/subrecipients/aliases.json` accepts. Names filed for three or more subrecipient reports are listed; the rest are counted. To accept one, add its normalized form to the alias file with a reason, after checking that it is the government\'s own office (method: `docs/findings-method.md`, "Subrecipients").',
    "",
  ];
  for (const year of years) {
    const h = how.get(year) ?? {};
    lines.push(
      `## Audit year ${year}`,
      "",
      `Pass-through rows matched: ${(h.normalized ?? 0).toLocaleString("en-US")} by the normalization, ${(h.alias ?? 0).toLocaleString("en-US")} through the alias file.`,
      "",
    );
    const byPlace = new Map<string, Unmatched[]>();
    for (const u of unmatched.get(year) ?? [])
      byPlace.set(u.placeId, [...(byPlace.get(u.placeId) ?? []), u]);
    for (const t of all) {
      const us = (byPlace.get(t.placeId) ?? []).sort(
        (a, b) => b.reports - a.reports || a.key.localeCompare(b.key),
      );
      if (us.length === 0) continue;
      const shown = us.filter((u) => u.reports >= REPORT_MIN);
      const rest = us.length - shown.length;
      lines.push(
        `### ${t.name}${t.kind === "city" ? `, ${t.postal}` : ""} (${t.placeId})`,
        "",
        ...(shown.length === 0
          ? []
          : [
              "| Normalized name | As filed | Reports |",
              "| --- | --- | --- |",
              ...shown.map((u) => `| ${u.key} | ${u.name.replace(/\|/g, "/")} | ${u.reports} |`),
            ]),
        ...(rest === 0
          ? []
          : [
              "",
              `And ${rest} name${rest === 1 ? "" : "s"} filed for fewer than ${REPORT_MIN} reports.`,
            ]),
        "",
      );
    }
  }
  return lines.join("\n");
}

async function main(): Promise<void> {
  const offline = process.argv.includes("--offline");
  const only = yearArgs(process.argv);
  const years = YEARS.filter((y) => only.length === 0 || only.includes(y));
  const all = targets();
  const m = matcher(all, readAliases());
  const ownReports = new Map(placeAudits().map((p) => [p.placeId, new Set(p.reportIds)]));
  const results = new Map<number, ReturnType<typeof aggregateYear>>();
  for (const year of years) {
    const input = await fetchYear(year, offline);
    results.set(year, aggregateYear(input, all, m, { ownReports }));
  }
  const sources = sourcesFromManifest();
  const sourceIds = sources.map((s) => s.id);
  const retrieved = lastOf(sources.map((s) => s.retrieved).sort());
  mkdirSync(OUT_DIR, { recursive: true });
  for (const t of all) {
    const file = validateSubrecipientsFile(
      {
        schemaVersion: 1,
        placeId: t.placeId,
        placeKind: t.kind,
        name: t.name,
        state: t.kind === "city" ? t.postal : null,
        sourceIds,
        retrieved,
        years: years.map((y) => entryOf(results, y).byPlace.get(t.placeId) ?? emptyYear(y)),
      },
      `data/subrecipients/${t.placeId}.json`,
    );
    await writeJsonIfChanged(join(OUT_DIR, `${t.placeId}.json`), file);
  }
  await writeJsonIfChanged(SOURCES, stampReceipts(sources, SOURCES));
  // Unpadded tables: docs/ isn't Prettier-formatted, and padding tripled the file's size.
  writeFileSync(
    REPORT,
    `${reviewReport(
      years,
      new Map(years.map((y) => [y, entryOf(results, y).unmatched])),
      new Map(years.map((y) => [y, entryOf(results, y).how])),
    )}\n`,
  );
  for (const y of years) {
    const r = entryOf(results, y);
    const n = [...r.byPlace.values()];
    console.log(
      `${y}: ${n.length} places with subrecipients; ${n.reduce((s, x) => s + x.subrecipients, 0)} subrecipient-place pairs; rows matched ${r.how.normalized} normalized, ${r.how.alias} alias`,
    );
  }
}

if (isMain(import.meta)) await main();
