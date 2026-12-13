// Stage-label aliases for Oklahoma (40), loaded by pipeline/budgets/lib/stage-aliases.ts. The place
// file (40.ts) takes each snapshot's stage from the document's edition (the Governor's Executive
// Budget is the proposal; the Board of Equalization packet OMES prepares after the session states
// the enacted appropriations), never from a header's words. It records each column with the
// document's name before the header as printed ("FY 2027 Executive Budget: FY 2027 Proposed
// Appropriation"), so an alias cannot match another publisher's column. Three headers need one:
//
// - The Executive Budget heads the Governor's recommendation "FY 2027 Proposed Appropriation",
//   "FY 2024 Recommended Appropriation" or "Proposed FY 2023 Appropriations": the general words read
//   "Appropriation" as the adopted stage too, but the column is the Governor's proposal (the
//   book's other columns are the current year's appropriations and the proposed adjustments).
// - The December Board of Equalization packet heads the General Revenue Fund estimate "PROPOSED
//   COLLECTION FY 2027 ESTIMATE Dec 2025" (FY 2023: "PROPOSED FY-2023 ESTIMATE 21-Dec"): the
//   estimate the Governor's Executive Budget rests on (the book states the same figure), recorded as
//   "Budgeted revenue estimate (...)" under the lead's ruling on revenue printed only as estimates.
// - The June Board of Equalization packet heads the prior year's certified estimate "FY 2026
//   ESTIMATE Jun 2025" (FY 2023: "FY 2023 ESTIMATE June 2022"): the estimate the Board certified
//   in June after the session's revenue laws, the one the enacted appropriations are measured
//   against, recorded as a budgeted revenue estimate of the adopted budget.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Oklahoma, 2026-12-13). Tests:
// tests/budgets/ok-readers.test.ts, including headers they must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

const OMES = "State of Oklahoma, Office of Management and Enterprise Services";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^FY (20\d\d) Executive Budget: (FY \1 Proposed Appropriation|FY \1 Recommended Appropriation|Proposed FY \1 Appropriations)$/,
    stage: "proposed",
    publisher: `${OMES} (the Governor's Executive Budget, "Balanced Budget by Agency")`,
    meaning: "The Governor's recommended appropriation for the budget year, by agency and in total",
  },
  {
    pattern:
      /^Board of Equalization, December (20\d\d) packet, Schedule 3: PROPOSED (COLLECTION )?FY[- ](20\d\d) ESTIMATE (Dec \1|\d\d-Dec)$/,
    stage: "proposed",
    publisher: `${OMES} (State Board of Equalization packet, December)`,
    meaning:
      "The General Revenue Fund estimate for the budget year proposed for the Board's December certification, which the Governor's Executive Budget uses (the budgeted revenue estimate of the proposal)",
  },
  {
    pattern:
      /^Board of Equalization, June (20\d\d) packet, Schedule 2: FY (20\d\d) ESTIMATE (Jun|June) (20\d\d)$/,
    stage: "adopted",
    publisher: `${OMES} (State Board of Equalization packet, June)`,
    meaning:
      "The General Revenue Fund estimate the Board certified in June for the year after the session's revenue laws, as the next June packet prints it (the budgeted revenue estimate of the enacted budget)",
  },
];
