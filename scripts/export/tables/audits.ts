// Audits: each place's two latest federal single audits and their findings (Federal Audit
// Clearinghouse), the subrecipients it passed federal money to whose own audits reported
// findings, and the state auditor's published reports.
import { validateAuditorReportsFile } from "../../../schema/auditor-reports.ts";
import { validatePlaceFindings } from "../../../schema/findings.ts";
import { validateSubrecipientsFile } from "../../../schema/subrecipients.ts";
import { bool, int, text } from "../columns.ts";
import { FileRows, type Extractor } from "../emit.ts";
import { cap, day, num, usd, val, who } from "../facts.ts";
import { dateWords } from "../../../site/ui/format.ts";

const scopeOf = (kind: string) => (kind === "state" ? "state_government" : "city_government");

const COUNT_WORDS: Record<string, string> = {
  findings: "Findings",
  materialWeaknesses: "Material weaknesses",
  significantDeficiencies: "Significant deficiencies",
  repeatFindings: "Repeat findings",
  findingsWithQuestionedCosts: "Findings with questioned costs",
  modifiedOpinions: "Findings that led to a modified opinion on a program",
  questionedCosts: "Findings that report questioned costs",
};

export const findings: Extractor = {
  def: {
    name: "findings",
    title: "Single audits and their findings (FAC)",
    description:
      "Each state's and city's two latest federal single audits from the Federal Audit Clearinghouse: the federal awards the audit covered and the counts of its findings by type (one row per audit and measure), and every finding (measure finding, one row each) with its programs, compliance requirements, type flags and a 300-character excerpt of the auditor's text (private people and firms redacted).",
    method: "docs/findings-method.md",
    extra: [
      text("report_id", "FAC's report id."),
      text("auditee", "The government audited, as it filed."),
      { name: "accepted", type: "DATE", description: "The day FAC accepted the report." },
      {
        name: "auditor_signed",
        type: "DATE",
        description: "The day the auditor certified the submission.",
      },
      text("report_url", "FAC's summary page for the audit."),
      text("pdf_url", "The audit report as filed."),
      text("reference_number", "A finding's number, as the auditor numbered it."),
      text("program", "The program or cluster a finding is filed under."),
      text("federal_agency", "That program's federal awarding agency."),
      text(
        "assistance_listings",
        "The finding's programs' Assistance Listing numbers, separated by semicolons.",
      ),
      int("program_count", "Programs the finding covers."),
      text(
        "compliance_requirements",
        "The compliance requirements the finding concerns, separated by semicolons.",
      ),
      bool("material_weakness", "A material weakness in internal control."),
      bool("significant_deficiency", "A significant deficiency."),
      bool("questioned_costs", "Reports questioned costs."),
      bool("repeat_finding", "Repeats an earlier finding."),
      bool("modified_opinion", "Led to a modified opinion on a program."),
      text("prior_reference_numbers", "The earlier findings a repeat finding repeats."),
      text(
        "excerpt",
        "300 characters of the finding's text, from the condition heading, private people and firms redacted.",
      ),
    ],
  },
  fact(r) {
    if (r.value === null) return null;
    const audit = `${cap(who(r))}'s single audit for ${String(r.year_label)}, accepted by the Federal Audit Clearinghouse on ${day(String(r.accepted))},`;
    if (r.measure === "counts.findings") return `${audit} reported ${num(val(r))} findings.`;
    if (r.measure === "totalFederalExpended")
      return `${audit} covered ${usd(val(r))} of federal awards.`;
    return null;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/findings", /^\d+\.json$/)) {
      const f = ctx.read(file, validatePlaceFindings);
      const p = ctx.place(f.placeId);
      const out = new FileRows(ctx, "findings", file, f.sourceIds);
      for (const a of f.audits) {
        const base = {
          place: p,
          scope: scopeOf(f.placeKind),
          year: a.auditYear,
          yearLabel: `the fiscal year ${dateWords(a.fiscalYearStart)} to ${dateWords(a.fiscalYearEnd)}`,
          start: a.fiscalYearStart,
          end: a.fiscalYearEnd,
          status: "final" as const,
          sourceId: out.pick(/general/),
        };
        const ax = {
          report_id: a.reportId,
          auditee: a.auditee,
          accepted: a.accepted,
          auditor_signed: a.auditorSigned,
          report_url: a.reportUrl,
          pdf_url: a.pdfUrl,
        };
        yield out.row({
          ...base,
          measure: "totalFederalExpended",
          label: "Federal awards the audit covered",
          value: a.totalFederalExpended,
          unit: "usd",
          extra: ax,
        });
        for (const [k, v] of Object.entries(a.counts)) {
          if (typeof v === "boolean") continue;
          yield out.row({
            ...base,
            measure: `counts.${k}`,
            label: COUNT_WORDS[k] ?? k,
            value: v,
            unit: "count",
            sourceId: out.pick(/findings-p/),
            extra: ax,
          });
        }
        for (const x of a.findings)
          yield out.row({
            ...base,
            measure: "finding",
            label: x.program,
            value: 1,
            unit: "count",
            sourceId: out.pick(/findings-text|findings-p/),
            extra: {
              ...ax,
              reference_number: x.referenceNumber,
              program: x.program,
              federal_agency: x.agency,
              assistance_listings: x.programs.map((pr) => pr.aln).join(";"),
              program_count: x.programCount,
              compliance_requirements: x.complianceRequirements.join(";") || null,
              material_weakness: x.types.materialWeakness,
              significant_deficiency: x.types.significantDeficiency,
              questioned_costs: x.types.questionedCosts,
              repeat_finding: x.types.repeatFinding,
              modified_opinion: x.types.modifiedOpinion,
              prior_reference_numbers: x.priorReferenceNumbers.join(";") || null,
              excerpt: x.excerpt,
            },
          });
      }
    }
  },
};

export const subrecipients: Extractor = {
  def: {
    name: "subrecipients",
    title: "Subrecipients' single audits (FAC)",
    description:
      "For each state and city, by audit year: the subrecipients (by UEI) whose own single audits list an award the place passed through to them, how many reported findings on such awards and the findings by type; the ten largest subrecipients with findings (organizations: local governments, nonprofits, universities, tribes); and the counts by the pass-through name they filed.",
    method: "docs/findings-method.md",
    extra: [
      text("part", "year, largest or pass_through."),
      text("subrecipient_name", "A subrecipient, as it filed its name (an organization)."),
      text("entity_type", "local, non-profit, higher-ed, tribal, state or unknown."),
      text("subrecipient_state", "The subrecipient's state."),
      text("report_id", "The subrecipient's FAC report."),
      text("report_url", "FAC's summary page for it."),
      text("pass_through_name", "The name the pass-through was filed under."),
      int("subrecipients", "Subrecipients counted."),
      int("with_findings", "Of those, how many reported findings."),
    ],
  },
  fact(r) {
    if (r.value === null || r.part !== "year" || r.measure !== "subrecipients") return null;
    return `In audit year ${String(r.fiscal_year)}, ${num(val(r))} organizations filed single audits with the Federal Audit Clearinghouse listing federal money passed through ${who(r)}; ${num(Number(r.with_findings))} of them reported findings on such awards.`;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/subrecipients", /^\d+\.json$/)) {
      const f = ctx.read(file, validateSubrecipientsFile);
      const p = ctx.place(f.placeId);
      const out = new FileRows(ctx, "subrecipients", file, f.sourceIds);
      for (const y of f.years) {
        const base = {
          place: p,
          scope: scopeOf(f.placeKind),
          year: y.auditYear,
          yearLabel: `audit year ${y.auditYear}`,
          status: "final" as const,
          asOf: f.retrieved,
          sourceId: out.pick(new RegExp(`general-${y.auditYear}`)),
        };
        const yx = { part: "year", subrecipients: y.subrecipients, with_findings: y.withFindings };
        yield out.row({
          ...base,
          measure: "subrecipients",
          label: "Subrecipients with a single audit",
          value: y.subrecipients,
          unit: "count",
          extra: yx,
        });
        yield out.row({
          ...base,
          measure: "withFindings",
          label: "Of them, with findings",
          value: y.withFindings,
          unit: "count",
          extra: yx,
        });
        for (const [k, v] of Object.entries(y.counts))
          yield out.row({
            ...base,
            measure: `counts.${k}`,
            label: COUNT_WORDS[k] ?? k,
            value: v,
            unit: "count",
            sourceId: out.pick(new RegExp(`findings-${y.auditYear}`)),
            extra: yx,
          });
        yield out.row({
          ...base,
          measure: "notListed",
          label: "Subrecipients with findings not listed among the largest",
          value: y.notListed,
          unit: "count",
          extra: yx,
        });
        for (const s of y.largest) {
          const sx = {
            part: "largest",
            subrecipient_name: s.name,
            entity_type: s.entityType,
            subrecipient_state: s.state,
            report_id: s.reportId,
            report_url: s.reportUrl,
          };
          yield out.row({
            ...base,
            measure: "largest.totalFederalExpended",
            label: s.name,
            value: s.totalFederalExpended,
            unit: "usd",
            extra: sx,
          });
          for (const [k, v] of Object.entries(s.counts))
            yield out.row({
              ...base,
              measure: `largest.counts.${k}`,
              label: `${s.name}: ${COUNT_WORDS[k] ?? k}`,
              value: v,
              unit: "count",
              extra: sx,
            });
        }
        for (const pt of y.byPassThrough) {
          const px = {
            part: "pass_through",
            pass_through_name: pt.name,
            subrecipients: pt.subrecipients,
            with_findings: pt.withFindings,
          };
          yield out.row({
            ...base,
            measure: "passThrough.subrecipients",
            label: pt.name,
            value: pt.subrecipients,
            unit: "count",
            sourceId: out.pick(new RegExp(`passthrough-${y.auditYear}`)),
            extra: px,
          });
          for (const [k, v] of Object.entries(pt.counts))
            yield out.row({
              ...base,
              measure: `passThrough.counts.${k}`,
              label: `${pt.name}: ${COUNT_WORDS[k] ?? k}`,
              value: v,
              unit: "count",
              sourceId: out.pick(new RegExp(`passthrough-${y.auditYear}`)),
              extra: px,
            });
        }
        yield out.row({
          ...base,
          measure: "passThrough.otherNames",
          label: "Other pass-through names",
          value: y.otherNames,
          unit: "count",
          extra: { part: "pass_through" },
        });
      }
    }
  },
};

export const auditorReports: Extractor = {
  def: {
    name: "auditor_reports",
    title: "State auditors' reports",
    description:
      "The reports a state's auditor published, as listed on the auditor's own site: one row per report (measure report, value 1), with its title, date, the agencies it concerns and its address. Titles, dates and links only.",
    method: "docs/findings-method.md",
    extra: [
      text("office", "The auditor's office."),
      text("title", "The report's title."),
      text(
        "report_date",
        "Its date, as precise as the list gives it (YYYY, YYYY-MM or YYYY-MM-DD).",
      ),
      text("agencies", "The agencies it concerns, separated by semicolons."),
      text("kind", "The kind of report, where the list says."),
      text("url", "The report's address."),
    ],
  },
  *rows(ctx) {
    for (const file of ctx.files("data/auditor-reports", /^\d+\.json$/)) {
      const f = ctx.read(file, validateAuditorReportsFile);
      const p = ctx.place(f.placeId);
      const out = new FileRows(ctx, "auditor_reports", file, f.sourceIds);
      for (const r of f.reports)
        yield out.row({
          place: p,
          scope: "state_auditor",
          measure: "report",
          label: r.title,
          year: Number(r.date.slice(0, 4)),
          yearLabel: dateWords(r.date),
          asOf: f.retrieved,
          value: 1,
          unit: "count",
          status: "final",
          extra: {
            office: f.office,
            title: r.title,
            report_date: r.date,
            agencies: r.agencies.join(";") || null,
            kind: r.kind,
            url: r.url,
          },
        });
    }
  },
};
