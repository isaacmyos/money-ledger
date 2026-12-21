// One place's joined agencies in its Ask AI file, dist/_ask/agencies/<id>.json, for get_agency
// (agency.ts): built from the same join as the agency pages (pages/agency-join.ts), so the tool and
// the pages give the same figures. Each layer keeps its own year and words; a layer the agency
// isn't in is null, with a line saying why, never a zero.
import { MIN_LAYERS } from "../../schema/agencies.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { agencyWords } from "../pages/agency-words.ts";
import { agencyPageHref } from "../pages/agencies-paths.ts";
import { layersWithData, placeAgencies } from "../pages/agency-join.ts";
import type { SiteData } from "../pages/data.ts";
import { extras, payrollScope } from "../pages/extras-data.ts";
import { agencyGlance, agencyHref } from "../pages/payroll.ts";
import { firstOf } from "../../shared/must.ts";

export interface AskAgency {
  name: string;
  page: string;
  /** Every spelling the layers use, for matching a question's words. */
  names: string[];
  checkbook: {
    payer_is_a: string;
    /** [fiscal year, paid, complete]. */
    years: [number, number, boolean][];
    lead_year: number;
    payees: { fiscal_year: number; total: number; listed: number; top: [string, number][] } | null;
  } | null;
  budget: {
    when: string;
    cycle: string;
    proposed_label: string | null;
    adopted_label: string | null;
    rows: { line: string; funds: string; proposed: number | null; adopted: number | null }[];
  } | null;
  payroll: {
    publisher: string;
    line: string;
    headcount_label: string;
    wages_label: string | null;
    groupings: { name: string; headcount: number; wages: number | null; page: string }[];
  } | null;
  findings: { audit_year: number; reference: string; program: string; names_it_as: string }[];
  /** Why a layer is missing, in words. */
  missing: string[];
}

export interface AskAgencies {
  id: string;
  unit: { one: string; many: string };
  notes: string[];
  agencies: AskAgency[];
}

const FUNDS = {
  all_funds: "all funds",
  general_fund: "general fund",
  non_general_fund: "other funds",
};

export function askAgencies(data: SiteData, file: PlaceFile): AskAgencies | null {
  const all = placeAgencies(data, file).filter((a) => layersWithData(a) >= MIN_LAYERS);
  if (all.length === 0) return null;
  const crosswalk = firstOf(all).crosswalk;
  const x = extras(data, file);
  const scope = payrollScope(file);
  const isCity = file.place.kind === "city";
  const unit = crosswalk.unit.one;
  return {
    id: file.place.id,
    unit: crosswalk.unit,
    notes: crosswalk.notes,
    agencies: all.map((a): AskAgency => {
      const missing: string[] = [];
      if (a.checkbook === null)
        missing.push(
          x.checkbook === null
            ? "No checkbook for this place on the site."
            : crosswalk.layers.checkbook === null
              ? (crosswalk.notes[0] ?? "The checkbook isn't joined to agencies here.")
              : `The checkbook has no row the site matches to this ${unit}.`,
        );
      if (a.budget === null)
        missing.push(
          x.budgets.length === 0
            ? "No budget for this place on the site."
            : `The latest budget on the site has no line the site matches to this ${unit}.`,
        );
      if (a.payroll === null)
        missing.push(
          x.payrollFor(scope) === null
            ? "No payroll file for this place on the site."
            : `The payroll file has no ${unit} the site matches to this one.`,
        );
      const cb = a.checkbook;
      const b = a.budget;
      const p = a.payroll;
      const glance = p === null ? null : agencyGlance(p.file, firstOf(p.agencies));
      return {
        name: a.entry.name,
        page: agencyPageHref({ file }, a.entry.slug),
        names: [
          ...new Set([
            a.entry.name,
            ...(a.entry.checkbook?.names ?? []),
            ...(a.entry.budget?.names ?? []),
            ...(a.entry.payroll?.names ?? []),
          ]),
        ],
        checkbook:
          cb === null
            ? null
            : {
                payer_is_a: agencyWords(cb.file, isCity).one,
                years: cb.years.map((y) => [y.fiscalYear, y.amount, y.complete]),
                lead_year: cb.lead.fiscalYear,
                payees:
                  cb.payees === null
                    ? null
                    : {
                        fiscal_year: cb.payees.fiscalYear,
                        total: cb.payees.total,
                        listed: cb.payees.listed,
                        top: cb.payees.top
                          .slice(0, 5)
                          .map((t) => [t.name.replace(/\s+/g, " "), t.amount]),
                      },
              },
        budget:
          b === null
            ? null
            : {
                when: b.when,
                cycle: b.cycle.cycleLabel,
                proposed_label: b.stageLabels.proposed,
                adopted_label: b.stageLabels.adopted,
                rows: b.rows.map((r) => ({
                  line: r.name,
                  funds: FUNDS[r.scope],
                  proposed: r.proposed?.amount ?? null,
                  adopted: r.adopted?.amount ?? null,
                })),
              },
        payroll:
          p === null || glance === null
            ? null
            : {
                publisher: p.file.publisher,
                line: glance.line,
                headcount_label: glance.stats[0]?.label ?? "Employees",
                wages_label: p.file.fields.wages ? (glance.stats[1]?.label ?? null) : null,
                groupings: p.agencies.map((g) => ({
                  name: g.name,
                  headcount: g.n,
                  wages: p.file.fields.wages ? g.wages : null,
                  page: agencyHref({ file, scope }, g),
                })),
              },
        findings: a.findings.map((f) => ({
          audit_year: f.audit.auditYear,
          reference: f.finding.referenceNumber,
          program: f.finding.program,
          names_it_as: f.phrase,
        })),
        missing,
      };
    }),
  };
}
