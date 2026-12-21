// Joins the four FAC reads into one record per audit and per finding. FAC keeps one findings row
// per finding per award line it touches, so a finding is the set of rows sharing a report and a
// reference number; a flag counts when any of its rows carries it.
import { agencyName } from "./agencies.ts";
import type { AwardRow, FacData, FindingRow } from "./fetch.ts";
import { programTitles } from "./labels.ts";
import { firstOf } from "../../shared/must.ts";

export interface Program {
  aln: string;
  /** One title per Assistance Listing (labels.ts, programTitles). */
  name: string;
  agency: string;
  /** The name the auditee filed, when it differs from the title. */
  filedName?: string;
}

type TitleOf = (aln: string, name: string, agency: string) => string;

export interface JoinedFinding {
  key: string; // `${reportId}#${referenceNumber}`
  reportId: string;
  referenceNumber: string;
  programs: Program[]; // every distinct program the finding names, by ALN
  clusters: string[];
  complianceRequirements: string; // FAC type_requirement letters, e.g. "ABE"
  materialWeakness: boolean;
  significantDeficiency: boolean;
  questionedCosts: boolean;
  repeat: boolean;
  priorReferenceNumbers: string[];
  modifiedOpinion: boolean;
  otherMatters: boolean;
  otherFindings: boolean;
  text: string | null;
}

export interface JoinedAudit {
  reportId: string;
  auditeeName: string;
  auditYear: number;
  fyStart: string;
  fyEnd: string;
  auditorSigned: string | null;
  accepted: string;
  totalFederalExpended: number;
  findings: JoinedFinding[];
}

const yes = (v: string): boolean => v.trim().toUpperCase() === "Y";
const NONE = /^(n\/?a|none|no|-+)?$/i;

/** Sort key for reference numbers like 2024-001 or 2024-1A, so 2024-2 comes before 2024-10. */
export const refSortKey = (ref: string): string =>
  ref.replace(/\d+/g, (d) => d.padStart(8, "0")).toLowerCase();

function programsOf(
  rows: FindingRow[],
  awards: Map<string, AwardRow>,
  titleOf: TitleOf,
): [Program[], string[]] {
  const programs = new Map<string, Program>();
  const clusters = new Set<string>();
  for (const r of rows) {
    const a = awards.get(`${r.report_id}|${r.award_reference}`);
    if (!a) continue;
    const aln = `${a.federal_agency_prefix}.${a.federal_award_extension}`;
    if (!programs.has(aln)) {
      const filed = a.federal_program_name.trim().replace(/\s+/g, " ");
      const agency = agencyName(a.federal_agency_prefix);
      const name = titleOf(aln, filed, agency);
      programs.set(aln, { aln, name, agency, ...(name === filed ? {} : { filedName: filed }) });
    }
    const cluster = a.cluster_name.trim();
    if (cluster && !/^n\/?a$/i.test(cluster)) clusters.add(cluster);
  }
  return [[...programs.values()].sort((a, b) => a.aln.localeCompare(b.aln)), [...clusters].sort()];
}

export function joinAudits(data: FacData, reportIds: string[]): Map<string, JoinedAudit> {
  const awards = new Map(data.awards.map((a) => [`${a.report_id}|${a.award_reference}`, a]));
  const titleOf = programTitles(
    data.awards.map((a) => ({
      aln: `${a.federal_agency_prefix}.${a.federal_award_extension}`,
      name: a.federal_program_name.trim().replace(/\s+/g, " "),
      agency: agencyName(a.federal_agency_prefix),
    })),
  );
  const texts = new Map(
    data.texts.map((t) => [`${t.report_id}#${t.finding_ref_number.trim()}`, t.finding_text]),
  );
  const rowsByFinding = new Map<string, FindingRow[]>();
  for (const r of data.findings) {
    const key = `${r.report_id}#${r.reference_number.trim()}`;
    const list = rowsByFinding.get(key) ?? [];
    list.push(r);
    rowsByFinding.set(key, list);
  }
  const findingsByReport = new Map<string, JoinedFinding[]>();
  for (const [key, rows] of rowsByFinding) {
    const first = firstOf(rows);
    const any = (f: (r: FindingRow) => string): boolean => rows.some((r) => yes(f(r)));
    const [programs, clusters] = programsOf(rows, awards, titleOf);
    const prior = new Set<string>();
    for (const r of rows)
      for (const p of r.prior_finding_ref_numbers.split(/[,;]\s*/))
        if (!NONE.test(p.trim())) prior.add(p.trim());
    const requirements = new Set(rows.flatMap((r) => r.type_requirement.trim().split("")));
    const finding: JoinedFinding = {
      key,
      reportId: first.report_id,
      referenceNumber: first.reference_number.trim(),
      programs,
      clusters,
      complianceRequirements: [...requirements].sort().join(""),
      materialWeakness: any((r) => r.is_material_weakness),
      significantDeficiency: any((r) => r.is_significant_deficiency),
      questionedCosts: any((r) => r.is_questioned_costs),
      repeat: any((r) => r.is_repeat_finding),
      priorReferenceNumbers: [...prior].sort(),
      modifiedOpinion: any((r) => r.is_modified_opinion),
      otherMatters: any((r) => r.is_other_matters),
      otherFindings: any((r) => r.is_other_findings),
      text: texts.get(key) ?? null,
    };
    const list = findingsByReport.get(first.report_id) ?? [];
    list.push(finding);
    findingsByReport.set(first.report_id, list);
  }
  const out = new Map<string, JoinedAudit>();
  for (const id of reportIds) {
    const g = data.general.find((r) => r.report_id === id);
    if (!g) throw new Error(`FAC general has no row for ${id}`);
    const total = Number(g.total_amount_expended);
    if (!Number.isFinite(total)) throw new Error(`${id}: total_amount_expended is not a number`);
    out.set(id, {
      reportId: id,
      auditeeName: g.auditee_name.trim(),
      auditYear: Number(g.audit_year),
      fyStart: g.fy_start_date,
      fyEnd: g.fy_end_date,
      auditorSigned: g.auditor_certified_date || null,
      accepted: g.fac_accepted_date,
      totalFederalExpended: Math.round(total),
      findings: (findingsByReport.get(id) ?? []).sort((a, b) =>
        refSortKey(a.referenceNumber).localeCompare(refSortKey(b.referenceNumber)),
      ),
    });
  }
  return out;
}
