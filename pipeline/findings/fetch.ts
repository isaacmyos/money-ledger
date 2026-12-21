// The four FAC reads behind the findings dataset, each one request for every covered report.
// run.ts calls fetchAll(); each read is served from the cache when it has been made before.
import { API, cachedGet, cachedPages, readFindingsManifest, reportUrl } from "./fac-api.ts";
import { allReportIds, placeAudits } from "./places.ts";
import { z } from "zod";
import { isMain } from "../lib/cli.ts";

/** A report's general record; the fields read are named, the rest kept as they come. */
export const generalRow = z.looseObject({
  report_id: z.string(),
  auditee_name: z.string(),
  auditee_uei: z.string(),
  audit_year: z.string(),
  fy_start_date: z.string(),
  fy_end_date: z.string(),
  fac_accepted_date: z.string(),
  auditor_certified_date: z.string().nullable(),
  auditee_certified_date: z.string().nullable(),
  submitted_date: z.string().nullable(),
  total_amount_expended: z.union([z.string(), z.number()]).nullable(),
});
export type GeneralRow = z.infer<typeof generalRow>;

export const findingRow = z.object({
  report_id: z.string(),
  reference_number: z.string(),
  award_reference: z.string(),
  type_requirement: z.string(),
  is_material_weakness: z.string(),
  is_significant_deficiency: z.string(),
  is_questioned_costs: z.string(),
  is_repeat_finding: z.string(),
  prior_finding_ref_numbers: z.string(),
  is_modified_opinion: z.string(),
  is_other_matters: z.string(),
  is_other_findings: z.string(),
});
export type FindingRow = z.infer<typeof findingRow>;

export const findingTextRow = z.object({
  report_id: z.string(),
  finding_ref_number: z.string(),
  finding_text: z.string(),
});
export type FindingTextRow = z.infer<typeof findingTextRow>;

export const awardRow = z.object({
  report_id: z.string(),
  award_reference: z.string(),
  federal_agency_prefix: z.string(),
  federal_award_extension: z.string(),
  federal_program_name: z.string(),
  amount_expended: z.union([z.string(), z.number()]),
  cluster_name: z.string(),
  findings_count: z.union([z.string(), z.number()]),
});
export type AwardRow = z.infer<typeof awardRow>;

export interface FacData {
  general: GeneralRow[];
  findings: FindingRow[];
  texts: FindingTextRow[];
  awards: AwardRow[];
}

const DIR = "data/raw/findings";

/** Steps run in this order; a step not yet cached is fetched (one request each). */
export async function fetchAll(offline: boolean, upTo = 4): Promise<Partial<FacData>> {
  const manifest = readFindingsManifest();
  const ids = allReportIds(placeAudits());
  const out: Partial<FacData> = {};
  const read = <S extends z.ZodType>(
    row: S,
    endpoint: string,
    select: string,
    order: string,
    file: string,
    what: string,
    extra = "",
  ): Promise<z.output<S>[]> =>
    cachedPages(
      manifest,
      (page) => reportUrl(endpoint, ids, select, order, page, extra),
      `${DIR}/${file}`,
      `FAC ${what}: ${ids.length} primary-government single audits`,
      offline,
      row,
    );
  // One row per report, so general needs no paging.
  out.general = await cachedGet(
    manifest,
    `${API}/general?report_id=in.(${ids.join(",")})&limit=20000`,
    `${DIR}/general.json`,
    `FAC general: ${ids.length} primary-government single audits`,
    offline,
    generalRow,
  );
  if (upTo < 2) return out;
  out.findings = await read(
    findingRow,
    "findings",
    "report_id,reference_number,award_reference,type_requirement,is_material_weakness,is_significant_deficiency,is_questioned_costs,is_repeat_finding,prior_finding_ref_numbers,is_modified_opinion,is_other_matters,is_other_findings",
    "report_id,reference_number,award_reference",
    "findings",
    "findings",
  );
  if (upTo < 3) return out;
  out.awards = await read(
    awardRow,
    "federal_awards",
    "report_id,award_reference,federal_agency_prefix,federal_award_extension,federal_program_name,amount_expended,cluster_name,findings_count",
    "report_id,award_reference",
    "federal-awards-with-findings",
    "federal awards with findings",
    "&findings_count=gt.0",
  );
  if (upTo < 4) return out;
  out.texts = await read(
    findingTextRow,
    "findings_text",
    "report_id,finding_ref_number,finding_text",
    "report_id,finding_ref_number",
    "findings-text",
    "findings text",
  );
  return out;
}

if (isMain(import.meta)) {
  const upTo = Number(process.argv.find((a) => /^--steps=\d$/.test(a))?.slice(8) ?? 4);
  const data = await fetchAll(process.argv.includes("--offline"), upTo);
  for (const [k, v] of Object.entries(data)) console.log(k, v?.length);
}
