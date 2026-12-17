// get_audits: what auditors found for one state or city, from three records kept apart as the
// Audits page keeps them (site/ask/audits-facts.ts): its own federal single audits, the single
// audits of the organizations it passed federal money to, and its state auditor's latest reports.
import type { AskAudits } from "./audits-facts.ts";

const KIND: Record<string, string> = {
  local: "local government",
  "non-profit": "nonprofit",
  "higher-ed": "college or university",
  tribal: "tribal government",
  state: "state agency",
  unknown: "organization",
};

export function auditsResult(
  name: string,
  a: AskAudits,
  dollars: (n: number) => string,
): Record<string, unknown> & { summary: string[]; sources: { label: string; href: string }[] } {
  const summary: string[] = [];
  const latest = a.own[0];
  if (latest !== undefined)
    summary.push(
      `${name}'s own single audit for audit year ${latest.auditYear}: ${latest.findings} findings, ${latest.materialWeaknesses} of them material weaknesses.`,
    );
  else if (a.ownNote !== null) summary.push(a.ownNote);
  const subYear = a.subrecipients?.years[0];
  if (subYear !== undefined && subYear.subrecipients > 0)
    summary.push(
      `Audit year ${subYear.auditYear}: ${subYear.subrecipients} organizations that spent federal money passed through ${name} filed single audits; ${subYear.withFindings} reported findings in those programs (${subYear.findings} findings, ${subYear.materialWeaknesses} material weaknesses).`,
    );
  if (a.reports !== null) {
    const r = a.reports.latest[0];
    if (r !== undefined)
      summary.push(`The ${a.reports.office}'s latest report: "${r[0]}" (${r[1]}).`);
  } else if (a.reportsWhyNot !== null) summary.push(a.reportsWhyNot);
  summary.push(
    "These are records of what auditors reported, not scores: the three records cover different things and years, so never add them together.",
  );
  return {
    place: name,
    own_single_audits: a.own.map((o) => ({
      audit_year: o.auditYear,
      fiscal_year_end: o.fiscalYearEnd,
      findings: o.findings,
      material_weaknesses: o.materialWeaknesses,
      significant_deficiencies: o.significantDeficiencies,
      repeat_findings: o.repeatFindings,
      findings_with_questioned_costs: o.withQuestionedCosts,
      report: o.reportUrl,
    })),
    subrecipients:
      a.subrecipients === null
        ? "not on this site"
        : {
            covers:
              "Single audits of organizations that spent federal awards passed through this government: only those spending enough federal money to need a single audit ($750,000 a year, $1,000,000 from fiscal years beginning October 2024), only federal pass-through money, and only where the audit names this government as the source in a spelling the method accepts. Findings count only in programs whose money came through it.",
            as_of: a.subrecipients.asOf,
            years: a.subrecipients.years.map((y) => ({
              audit_year: y.auditYear,
              subrecipients_with_single_audits: y.subrecipients,
              with_findings: y.withFindings,
              findings: y.findings,
              material_weaknesses: y.materialWeaknesses,
              significant_deficiencies: y.significantDeficiencies,
              findings_with_questioned_costs: y.withQuestionedCosts,
              largest_with_findings: y.largest.map(([n, st, kind, spent, f, mw, url]) => ({
                name: n,
                state: st,
                kind: KIND[kind] ?? "organization",
                federal_spending_in_its_audit: dollars(spent),
                findings: f,
                material_weaknesses: mw,
                report: url,
              })),
              not_named: y.notNamed,
            })),
          },
    state_auditor_reports:
      a.reports === null
        ? (a.reportsWhyNot ?? "not on this site")
        : {
            office: a.reports.office,
            covers: a.reports.covers,
            latest: a.reports.latest.map(([title, date, kind, agencies, url]) => ({
              title,
              date,
              kind,
              agencies,
              link: url,
            })),
            every_report: a.reports.listUrl,
          },
    summary,
    sources: [{ label: `${name}: what auditors found`, href: a.href }],
  };
}
