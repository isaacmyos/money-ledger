// Spot-checks five places against FAC itself: one fresh API read of their latest audits' findings
// (a narrower query than the pipeline's, cached like every read) and each audit's public summary
// page, which shows the number of findings and the total federal expenditure.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/spotcheck.ts   (prints a Markdown table)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validatePlaceFindings } from "../../schema/findings.ts";
import { sha256Hex } from "../lib/hash.ts";
import { formatJson } from "../lib/json.ts";
import { sortedManifest } from "../lib/manifest.ts";
import { API, cachedGet, MANIFEST_PATH, ROOT, readFindingsManifest } from "./fac-api.ts";

const PLACES = ["27", "17", "2404000", "3651000", "2743000"];

interface Row {
  report_id: string;
  reference_number: string;
  is_material_weakness: string;
  is_significant_deficiency: string;
  is_repeat_finding: string;
  is_questioned_costs: string;
}

/** A summary page, cached under data/raw/findings/spotcheck-pages/ and recorded in the manifest. */
async function page(reportId: string): Promise<string> {
  const url = `https://app.fac.gov/dissemination/summary/${reportId}`;
  const rel = `data/raw/findings/spotcheck-pages/${reportId}.html`;
  const abs = join(ROOT, rel);
  let text: string;
  if (existsSync(abs)) text = readFileSync(abs, "utf8");
  else {
    const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${reportId} summary page`);
    text = await res.text();
    mkdirSync(join(ROOT, "data/raw/findings/spotcheck-pages"), { recursive: true });
    writeFileSync(abs, text);
  }
  const manifest = readFindingsManifest();
  if (!manifest.entries.some((e) => e.url === url)) {
    manifest.entries.push({
      url,
      label: `FAC summary page for ${reportId} (spot-check)`,
      path: rel,
      retrieved: new Date().toISOString().slice(0, 10),
      sha256: sha256Hex(text),
      bytes: Buffer.byteLength(text),
    });
    writeFileSync(MANIFEST_PATH, await formatJson(sortedManifest(manifest)));
  }
  return text;
}

const plain = (html: string): string =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");

const files = PLACES.map((id) =>
  validatePlaceFindings(
    JSON.parse(readFileSync(join(ROOT, "data/findings", `${id}.json`), "utf8")),
    id,
  ),
);
const ids = files.map((f) => f.audits[0]!.reportId).sort();
const select =
  "report_id,reference_number,is_material_weakness,is_significant_deficiency,is_repeat_finding,is_questioned_costs";
const rows = await cachedGet<Row>(
  readFindingsManifest(),
  `${API}/findings?report_id=in.(${ids.join(",")})&select=${select}&limit=20000`,
  "data/raw/findings/spotcheck-findings.json",
  "FAC findings for the five spot-checked audits (independent read)",
  process.argv.includes("--offline"),
);

console.log(
  "| Place | Audit | Findings (ours / FAC page / API) | Material weaknesses (ours / API) | Significant deficiencies (ours / API) | Repeat (ours / API) | Questioned costs (ours / API) | Federal spending (ours / FAC page) | Match |",
);
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const f of files) {
  const a = f.audits[0]!;
  const mine = rows.filter((r) => r.report_id === a.reportId);
  const by = new Map<string, Row[]>();
  for (const r of mine) by.set(r.reference_number, [...(by.get(r.reference_number) ?? []), r]);
  const count = (k: keyof Row): number =>
    [...by.values()].filter((rs) => rs.some((r) => r[k] === "Y")).length;
  const text = plain(await page(a.reportId));
  const pageFindings = Number(/Findings: (\d+)/.exec(text)?.[1] ?? NaN);
  const pageTotal = Number(
    /Total federal expenditure: \$([\d,]+)/.exec(text)?.[1]?.replace(/,/g, "") ?? NaN,
  );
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
    c.findings === pageFindings &&
    c.materialWeaknesses === api.mw &&
    c.significantDeficiencies === api.sd &&
    c.repeatFindings === api.rep &&
    c.questionedCosts === api.qc &&
    a.totalFederalExpended === pageTotal;
  const money = (n: number): string => `$${n.toLocaleString("en-US")}`;
  console.log(
    `| ${f.name} | [${a.auditYear}](${a.reportUrl}) | ${c.findings} / ${pageFindings} / ${api.findings} | ${c.materialWeaknesses} / ${api.mw} | ${c.significantDeficiencies} / ${api.sd} | ${c.repeatFindings} / ${api.rep} | ${c.questionedCosts ? "yes" : "no"} / ${api.qc ? "yes" : "no"} | ${money(a.totalFederalExpended)} / ${money(pageTotal)} | ${ok ? "yes" : "NO"} |`,
  );
}
