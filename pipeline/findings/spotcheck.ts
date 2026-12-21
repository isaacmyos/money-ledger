// Spot-checks five places against FAC itself, with two fresh API reads of their latest audits (each
// a narrower query than the pipeline's, cached like every read): the findings, whose flags are
// counted here, and the general record, which gives the total federal expenditure.
// FAC's web pages (app.fac.gov) are not read: its robots.txt disallows all crawling. They stay only
// as links for readers.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/spotcheck.ts [--offline]   (prints a Markdown table)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePlaceFindings } from "../../schema/findings.ts";
import { API, cachedGet, ROOT, readFindingsManifest } from "./fac-api.ts";
import { z } from "zod";
import { firstOf } from "../../shared/must.ts";

const PLACES = ["27", "17", "2404000", "3651000", "2743000"];

const findingFlags = z.object({
  report_id: z.string(),
  reference_number: z.string(),
  is_material_weakness: z.string(),
  is_significant_deficiency: z.string(),
  is_repeat_finding: z.string(),
  is_questioned_costs: z.string(),
});
const expended = z.object({
  report_id: z.string(),
  total_amount_expended: z.union([z.string(), z.number()]).nullable(),
});

const files = PLACES.map((id) =>
  validatePlaceFindings(
    JSON.parse(readFileSync(join(ROOT, "data/findings", `${id}.json`), "utf8")),
    id,
  ),
);
const ids = files.map((f) => firstOf(f.audits).reportId).sort();
const select =
  "report_id,reference_number,is_material_weakness,is_significant_deficiency,is_repeat_finding,is_questioned_costs";
const offline = process.argv.includes("--offline");
const rows = await cachedGet(
  readFindingsManifest(),
  `${API}/findings?report_id=in.(${ids.join(",")})&select=${select}&limit=20000`,
  "data/raw/findings/spotcheck-findings.json",
  "FAC findings for the five spot-checked audits (independent read)",
  offline,
  findingFlags,
);
const general = await cachedGet(
  readFindingsManifest(),
  `${API}/general?report_id=in.(${ids.join(",")})&select=report_id,total_amount_expended&limit=20000`,
  "data/raw/findings/spotcheck-general.json",
  "FAC general records for the five spot-checked audits (independent read)",
  offline,
  expended,
);

console.log(
  "| Place | Audit | Findings (ours / API) | Material weaknesses (ours / API) | Significant deficiencies (ours / API) | Repeat (ours / API) | Questioned costs (ours / API) | Federal spending (ours / API) | Match |",
);
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const f of files) {
  const a = firstOf(f.audits);
  const mine = rows.filter((r) => r.report_id === a.reportId);
  const by = new Map<string, z.infer<typeof findingFlags>[]>();
  for (const r of mine) by.set(r.reference_number, [...(by.get(r.reference_number) ?? []), r]);
  const count = (k: keyof z.infer<typeof findingFlags>): number =>
    [...by.values()].filter((rs) => rs.some((r) => r[k] === "Y")).length;
  const gen = general.filter((g) => g.report_id === a.reportId);
  const apiTotal = gen.length === 1 ? Number(firstOf(gen).total_amount_expended ?? NaN) : NaN;
  const api = {
    findings: by.size,
    mw: count("is_material_weakness"),
    sd: count("is_significant_deficiency"),
    rep: count("is_repeat_finding"),
    qc: count("is_questioned_costs") > 0,
  };
  const c = a.counts;
  const ok =
    c.findings === api.findings &&
    c.materialWeaknesses === api.mw &&
    c.significantDeficiencies === api.sd &&
    c.repeatFindings === api.rep &&
    c.questionedCosts === api.qc &&
    a.totalFederalExpended === apiTotal;
  const money = (n: number): string => `$${n.toLocaleString("en-US")}`;
  console.log(
    `| ${f.name} | [${a.auditYear}](${a.reportUrl}) | ${c.findings} / ${api.findings} | ${c.materialWeaknesses} / ${api.mw} | ${c.significantDeficiencies} / ${api.sd} | ${c.repeatFindings} / ${api.rep} | ${c.questionedCosts ? "yes" : "no"} / ${api.qc ? "yes" : "no"} | ${money(a.totalFederalExpended)} / ${money(apiTotal)} | ${ok ? "yes" : "NO"} |`,
  );
}
