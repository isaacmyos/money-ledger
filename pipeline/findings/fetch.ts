// The four FAC reads behind the findings dataset, each one request for every covered report.
// run.ts calls fetchAll(); each read is served from the cache when it has been made before.
import { API, cachedGet, cachedPages, readFindingsManifest, reportUrl } from "./fac-api.ts";
import { allReportIds, placeAudits } from "./places.ts";

export interface GeneralRow {
  report_id: string;
  auditee_name: string;
  auditee_uei: string;
  audit_year: string;
  fy_start_date: string;
  fy_end_date: string;
  fac_accepted_date: string;
  auditor_certified_date: string | null;
  auditee_certified_date: string | null;
  submitted_date: string | null;
  total_amount_expended: string | number | null;
  [key: string]: unknown;
}

export interface FindingRow {
  report_id: string;
  reference_number: string;
  award_reference: string;
  type_requirement: string;
  is_material_weakness: string;
  is_significant_deficiency: string;
  is_questioned_costs: string;
  is_repeat_finding: string;
  prior_finding_ref_numbers: string;
  is_modified_opinion: string;
  is_other_matters: string;
  is_other_findings: string;
}

export interface FindingTextRow {
  report_id: string;
  finding_ref_number: string;
  finding_text: string;
}

export interface AwardRow {
  report_id: string;
  award_reference: string;
  federal_agency_prefix: string;
  federal_award_extension: string;
  federal_program_name: string;
  amount_expended: string | number;
  cluster_name: string;
  findings_count: string | number;
}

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
  const read = <T>(
    endpoint: string,
    select: string,
    order: string,
    file: string,
    what: string,
    extra = "",
  ): Promise<T[]> =>
    cachedPages<T>(
      manifest,
      (page) => reportUrl(endpoint, ids, select, order, page, extra),
      `${DIR}/${file}`,
      `FAC ${what}: ${ids.length} primary-government single audits`,
      offline,
    );
  // One row per report, so general needs no paging.
  out.general = await cachedGet<GeneralRow>(
    manifest,
    `${API}/general?report_id=in.(${ids.join(",")})&limit=20000`,
    `${DIR}/general.json`,
    `FAC general: ${ids.length} primary-government single audits`,
    offline,
  );
  if (upTo < 2) return out;
  out.findings = await read<FindingRow>(
    "findings",
    "report_id,reference_number,award_reference,type_requirement,is_material_weakness,is_significant_deficiency,is_questioned_costs,is_repeat_finding,prior_finding_ref_numbers,is_modified_opinion,is_other_matters,is_other_findings",
    "report_id,reference_number,award_reference",
    "findings",
    "findings",
  );
  if (upTo < 3) return out;
  out.awards = await read<AwardRow>(
    "federal_awards",
    "report_id,award_reference,federal_agency_prefix,federal_award_extension,federal_program_name,amount_expended,cluster_name,findings_count",
    "report_id,award_reference",
    "federal-awards-with-findings",
    "federal awards with findings",
    "&findings_count=gt.0",
  );
  if (upTo < 4) return out;
  out.texts = await read<FindingTextRow>(
    "findings_text",
    "report_id,finding_ref_number,finding_text",
    "report_id,finding_ref_number",
    "findings-text",
    "findings text",
  );
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const upTo = Number(process.argv.find((a) => /^--steps=\d$/.test(a))?.slice(8) ?? 4);
  const data = await fetchAll(process.argv.includes("--offline"), upTo);
  for (const [k, v] of Object.entries(data)) console.log(k, v?.length);
}
