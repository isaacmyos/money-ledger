// What auditors found, for Ask AI's get_audits (site/ask/audits-tool.ts), from the same files as
// the Audits page: the place's own single audits (data/findings/), its subrecipients' single
// audits (data/subrecipients/) and its state auditor's latest reports (data/auditor-reports/).
// Organizations only: FAC's auditees are entities, and the lists leave out any name that could be
// a person's.
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../pages/data.ts";
import { auditorReportsOf, subrecipientsOf } from "../pages/findings-depth-data.ts";
import { dateWords } from "../ui/format.ts";
import { findingsPath } from "../pages/findings-words.ts";

/** Reports and subrecipients kept per place: enough to answer from; the page has the rest. */
const ASK_REPORTS = 10;

export interface AskAudits {
  href: string;
  /** The place's own single audits, newest first. */
  own: {
    auditYear: number;
    fiscalYearEnd: string;
    findings: number;
    materialWeaknesses: number;
    significantDeficiencies: number;
    repeatFindings: number;
    withQuestionedCosts: number;
    reportUrl: string;
  }[];
  ownNote: string | null;
  subrecipients: {
    asOf: string;
    years: {
      auditYear: number;
      subrecipients: number;
      withFindings: number;
      findings: number;
      materialWeaknesses: number;
      significantDeficiencies: number;
      withQuestionedCosts: number;
      /** [name, state, kind, federal spending in its audit, findings, material weaknesses, FAC link]. */
      largest: [string, string | null, string, number, number, number, string][];
      notNamed: number;
    }[];
  } | null;
  reports: {
    office: string;
    listUrl: string;
    covers: string;
    /** [title, date in words, kind, agencies, link]. */
    latest: [string, string, string | null, string[], string][];
  } | null;
  /** Why a state's auditor's reports aren't listed, in the site's words. */
  reportsWhyNot: string | null;
}

export function askAudits(data: SiteData, file: PlaceFile): AskAudits | null {
  const own = data.findings.byPlace.get(file.place.id);
  const sub = subrecipientsOf(data, file.place.id);
  const reports = auditorReportsOf(data, file.place.id);
  if (own === undefined && sub === null && reports === null) return null;
  const gap = data.gaps?.get(`${file.place.id} auditor_reports`);
  return {
    href: `/${findingsPath(file.place.slug)}/`,
    own: (own?.audits ?? []).map((a) => ({
      auditYear: a.auditYear,
      fiscalYearEnd: a.fiscalYearEnd,
      findings: a.counts.findings,
      materialWeaknesses: a.counts.materialWeaknesses,
      significantDeficiencies: a.counts.significantDeficiencies,
      repeatFindings: a.counts.repeatFindings,
      withQuestionedCosts: a.counts.findingsWithQuestionedCosts,
      reportUrl: a.reportUrl,
    })),
    ownNote: own?.note ?? null,
    subrecipients:
      sub === null
        ? null
        : {
            asOf: dateWords(sub.retrieved),
            years: sub.years.map((y) => ({
              auditYear: y.auditYear,
              subrecipients: y.subrecipients,
              withFindings: y.withFindings,
              findings: y.counts.findings,
              materialWeaknesses: y.counts.materialWeaknesses,
              significantDeficiencies: y.counts.significantDeficiencies,
              withQuestionedCosts: y.counts.questionedCosts,
              largest: y.largest.map((s) => [
                s.name,
                s.state,
                s.entityType,
                s.totalFederalExpended,
                s.counts.findings,
                s.counts.materialWeaknesses,
                s.reportUrl,
              ]),
              notNamed: y.notListed,
            })),
          },
    reports:
      reports === null
        ? null
        : {
            office: reports.office,
            listUrl: reports.listUrl,
            covers: reports.covers,
            latest: reports.reports
              .slice(0, ASK_REPORTS)
              .map((r) => [r.title, dateWords(r.date), r.kind, r.agencies, r.url]),
          },
    reportsWhyNot: reports === null && gap !== undefined ? gap.text : null,
  };
}
