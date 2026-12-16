// Which Federal Audit Clearinghouse rows are a place's own primary-government audit. A UEI alone is
// not enough: a city's agencies can file under the city's UEI (Des Moines's Municipal Housing
// Agency does, QA cities-a I1), so a row must also carry the government's own name. FAC's entity
// type is checked too, but it is self-reported and sometimes wrong, so the few mislabeled audits
// are listed below by report ID instead of being dropped.
import { z } from "zod";

/** One row of FAC's general table, as fac.ts requests it. */
/** A FAC general record, with the columns fac.ts selects. */
export const facRow = z.object({
  report_id: z.string(),
  auditee_name: z.string(),
  auditee_state: z.string(),
  auditee_uei: z.string(),
  fy_end_date: z.string(),
  fac_accepted_date: z.string(),
  audit_year: z.string(),
  entity_type: z.string(),
});
export type FacRow = z.infer<typeof facRow>;

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The name a state's primary-government audit is filed under: "State of Ohio", "Commonwealth of
 * Virginia", "STATE OF ALABAMA DEPARTMENT OF FINANCE", "State of Texas C/O Comptroller of Public
 * Accounts", "Executive Office of the State of Idaho", "Government of the District of Columbia".
 */
export function stateAuditeePattern(stateName: string): RegExp {
  return new RegExp(
    `^(the )?((state|commonwealth) of|executive office of the state of|government of the) ${escape(stateName)}\\b`,
    "i",
  );
}

/** "City of Manchester, NH", "City of Portland Maine" and "City of El Paso, TX" lose the state. */
export function withoutStateSuffix(name: string, stateName: string, postal: string): string {
  return name
    .trim()
    .replace(new RegExp(`,?\\s+(${escape(stateName)}|${postal})\\.?$`, "i"), "")
    .trim();
}

/** A state's rows: its UEI, under the state's own name. */
export function stateRows(rows: readonly FacRow[], uei: string, stateName: string): FacRow[] {
  const name = stateAuditeePattern(stateName);
  return rows.filter((r) => r.auditee_uei === uei && name.test(r.auditee_name.trim()));
}

/**
 * A city's rows: every UEI an exact-name match used (a city can change UEI between years, as
 * Albuquerque did in 2025, and FAC has Chicago's 2025 audit under Wisconsin), then only the rows
 * under the city government's own name, so an agency sharing the UEI is left out.
 */
export function cityRows(
  rows: readonly FacRow[],
  state: { name: string; postal: string },
  own: RegExp,
): FacRow[] {
  // Both forms: "The City of New York" ends in its state's name.
  const named = (r: FacRow) =>
    own.test(r.auditee_name.trim()) ||
    own.test(withoutStateSuffix(r.auditee_name, state.name, state.postal));
  const ueis = new Set(
    rows.filter((r) => r.auditee_state === state.postal && named(r)).map((r) => r.auditee_uei),
  );
  return rows.filter((r) => ueis.has(r.auditee_uei) && named(r));
}

/** The entity type a primary government's audit should carry. */
export const EXPECTED_ENTITY_TYPE = { state: "state", city: "local" } as const;

/**
 * Primary-government audits FAC files under another entity type (checked 2026-12-12 in
 * data/raw/transparency/fac-general-primary-governments-2023-2025.json): the auditee chose it.
 */
export const MISLABELED_ENTITY_TYPE: Readonly<Record<string, string>> = {
  "2023-06-GSAFAC-0000063713":
    "State of Arizona's fiscal 2023 audit is filed as a local government.",
  "2024-06-GSAFAC-0000357232": "Salt Lake City Corporation's audits are filed as a non-profit.",
  "2025-06-GSAFAC-0000399640": "Salt Lake City Corporation's audits are filed as a non-profit.",
};

/**
 * Audits FAC serves only as a later version, so the date the first version was accepted isn't
 * public. Checked with api.fac.gov on 2026-12-12: the State of Alaska's fiscal 2024 audit has
 * resubmission_version 2 and no earlier version is served for its UEI (QA states-a, Alaska row).
 */
export const RESUBMITTED: Readonly<Record<string, number>> = {
  "2024-06-GSAFAC-0000435498": 2,
};
