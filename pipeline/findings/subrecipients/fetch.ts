// The FAC reads behind the subrecipient layer, for each audit year: the pass-through rows whose
// pass-through name starts with a covered government's name (in groups of prefixes), every
// report's general record, and every finding row. All are wide, paged reads of api.fac.gov, cached
// under data/raw/findings-subrecipients/ with their sha256 in
// data/raw-manifests/findings-subrecipients.json; a cached page is never requested again.
// The public DEMO_KEY allows about ten requests an hour, so a run waits out a rate limit (HTTP 429)
// and carries on where it stopped. Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1.
import { join } from "node:path";
import { z } from "zod";
import { readManifest, type Manifest } from "../../lib/manifest.ts";
import { API, cachedGet, PAGE, ROOT } from "../fac-api.ts";
import { retrievalPatterns, targets } from "./targets.ts";
import { yearArgs, isMain } from "../../lib/cli.ts";
import { lastOf } from "../../../shared/must.ts";

export const WORKER = "findings-subrecipients";
export const MANIFEST = join(ROOT, `data/raw-manifests/${WORKER}.json`);
const DIR = `data/raw/${WORKER}`;

/** The audit years the layer covers, newest first. */
export const YEARS = [2025, 2024] as const;

const flag = z.enum(["Y", "N", ""]);

export const passRow = z.strictObject({
  report_id: z.string(),
  award_reference: z.string(),
  passthrough_name: z.string().nullable(),
});
export type PassRow = z.infer<typeof passRow>;

export const generalRow = z.strictObject({
  report_id: z.string(),
  auditee_uei: z.string(),
  auditee_name: z.string(),
  auditee_state: z.string().nullable(),
  entity_type: z.string().nullable(),
  audit_year: z.string(),
  fy_end_date: z.string(),
  total_amount_expended: z.union([z.string(), z.number()]).nullable(),
  resubmission_status: z.string().nullable(),
  is_public: z.boolean().nullable(),
});
export type SubGeneralRow = z.infer<typeof generalRow>;

export const findingRow = z.strictObject({
  report_id: z.string(),
  reference_number: z.string(),
  award_reference: z.string(),
  is_material_weakness: flag,
  is_significant_deficiency: flag,
  is_questioned_costs: flag,
  is_repeat_finding: flag,
});
export type SubFindingRow = z.infer<typeof findingRow>;

export interface YearData {
  year: number;
  pass: PassRow[];
  general: SubGeneralRow[];
  findings: SubFindingRow[];
}

/**
 * Pages run by report id, not by offset: FAC answered offset pages of these reads with timeouts.
 * A full page drops its last report's rows, and the next page starts at that report
 * (report_id=gte.<id>), so no report is split between pages.
 */
const after = (from: string | null): string =>
  `${from === null ? "" : `&report_id=gte.${from}`}&limit=${PAGE}`;

/** The pass-through read for one group of name prefixes; the URL is built the same way every run. */
export function passUrl(year: number, patterns: readonly string[], from: string | null): string {
  const or = patterns.map((p) => `passthrough_name.ilike.${encodeURIComponent(p)}`).join(",");
  return `${API}/passthrough?audit_year=eq.${year}&or=(${or})&select=report_id,award_reference,passthrough_name&order=report_id,award_reference,passthrough_name,passthrough_id${after(from)}`;
}

export function generalUrl(year: number, from: string | null): string {
  return `${API}/general?audit_year=eq.${year}&select=report_id,auditee_uei,auditee_name,auditee_state,entity_type,audit_year,fy_end_date,total_amount_expended,resubmission_status,is_public&order=report_id${after(from)}`;
}

export function findingsUrl(year: number, from: string | null): string {
  return `${API}/findings?audit_year=eq.${year}&select=report_id,reference_number,award_reference,is_material_weakness,is_significant_deficiency,is_questioned_costs,is_repeat_finding&order=report_id,reference_number,award_reference${after(from)}`;
}

/** Every page of a read, one request per page, each cached; see `after` for how pages split. */
async function reportPages<S extends z.ZodType<{ report_id: string }>>(
  manifest: Manifest,
  urlFor: (from: string | null) => string,
  relBase: string,
  label: string,
  offline: boolean,
  row: S,
): Promise<z.output<S>[]> {
  const rows: z.output<S>[] = [];
  let from: string | null = null;
  for (let page = 1; ; page++) {
    const part: z.output<S>[] = await cachedGet(
      manifest,
      urlFor(from),
      `${relBase}-p${page}.json`,
      `${label} (page ${page})`,
      offline,
      row,
    );
    if (part.length < PAGE) return [...rows, ...part];
    const last: string = lastOf(part).report_id;
    const kept = part.filter((r: z.output<S>) => r.report_id !== last);
    if (kept.length === 0) throw new Error(`${label}: one report fills a page`);
    for (const r of kept) rows.push(r);
    from = last;
  }
}

export const readSubManifest = (): Manifest => readManifest(MANIFEST, WORKER);

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Retries a read that hit the hourly rate limit (HTTP 429), found the API busy (HTTP 502-504,
 * "Timed out acquiring connection from connection pool") or lost the connection; cached pages are
 * served again at no cost.
 */
async function patiently<T>(what: string, read: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const limited = message.includes("HTTP 429");
      const busy = /HTTP 50[234]|fetch failed|terminated|other side closed/.test(message);
      if ((!limited && !busy) || attempt >= 40) throw error;
      const minutes = limited ? 8 : 3;
      console.log(`${what}: ${limited ? "rate limited" : "API busy"}; waiting ${minutes} minutes`);
      await sleep(minutes * 60_000);
    }
  }
}

export async function fetchYear(year: number, offline: boolean): Promise<YearData> {
  const manifest = readSubManifest();
  const groups = retrievalPatterns(targets());
  const pass: PassRow[] = [];
  for (const [i, patterns] of groups.entries()) {
    const label = `FAC pass-through rows naming a covered government, audit year ${year}, group ${i + 1} of ${groups.length}`;
    // A loop, not push(...rows): a group can return hundreds of thousands of rows.
    for (const r of await patiently(label, () =>
      reportPages(
        manifest,
        (from) => passUrl(year, patterns, from),
        `${DIR}/passthrough-${year}-g${i + 1}`,
        label,
        offline,
        passRow,
      ),
    ))
      pass.push(r);
  }
  const generalLabel = `FAC general records, audit year ${year}`;
  const general = await patiently(generalLabel, () =>
    reportPages(
      manifest,
      (from) => generalUrl(year, from),
      `${DIR}/general-${year}`,
      generalLabel,
      offline,
      generalRow,
    ),
  );
  const findingsLabel = `FAC findings, audit year ${year}`;
  const findings = await patiently(findingsLabel, () =>
    reportPages(
      manifest,
      (from) => findingsUrl(year, from),
      `${DIR}/findings-${year}`,
      findingsLabel,
      offline,
      findingRow,
    ),
  );
  return { year, pass, general, findings };
}

if (isMain(import.meta)) {
  const offline = process.argv.includes("--offline");
  const only = yearArgs(process.argv);
  for (const year of YEARS.filter((y) => only.length === 0 || only.includes(y))) {
    const d = await fetchYear(year, offline);
    console.log(year, d.pass.length, d.general.length, d.findings.length);
  }
}
