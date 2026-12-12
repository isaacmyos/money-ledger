// Pure builders: raw USAspending numbers (in cents) in, validated flow files out.
import { alnDisplayTitle } from "../lib/aln.ts";
import {
  ALL_AWARD_TYPES,
  FLOW_TYPES,
  type AwardType,
  RECIPIENT_GROUPS,
  type FlowType,
  type FlowsNationalFile,
  type FlowsPlaceFile,
  type RecipientGroup,
} from "../../schema/flows.ts";
import type { CategoryRow } from "./api.ts";
import { FISCAL_YEAR, PERIOD, TOP_AGENCIES, TOP_PROGRAMS } from "./config.ts";
import { apportionTo, centsToDollars, sumOf } from "./rounding.ts";

export const TERRITORIES: Record<string, string> = {
  PR: "Puerto Rico",
  VI: "U.S. Virgin Islands",
  GU: "Guam",
  MP: "Northern Mariana Islands",
  AS: "American Samoa",
};

export interface StateRef {
  id: string; // FIPS
  name: string;
  code: string; // postal code, USAspending's shape code
}

export interface NationalInputs {
  /** USAspending's own total for the filters, with no place filter, per type, in cents. */
  nationalCents: Record<AwardType, number>;
  /** Place-of-performance rows per type, in cents, keyed by state or territory code. */
  geographyCents: Record<FlowType, Map<string, number>>;
  /** Place-of-performance rows outside the USA per type: sum of all foreign countries. */
  foreignCents: Record<FlowType, number>;
}

export function buildNational(
  states: StateRef[],
  input: NationalInputs,
  extra: Pick<FlowsNationalFile, "sourceIds" | "yearChoice" | "notes">,
): FlowsNationalFile {
  const known = new Map<string, { id: string; name: string; kind: "state" | "territory" }>();
  for (const state of states)
    known.set(state.code, { id: state.id, name: state.name, kind: "state" });
  for (const [code, name] of Object.entries(TERRITORIES))
    known.set(code, { id: code, name, kind: "territory" });

  const nationalTotals = Object.fromEntries(
    ALL_AWARD_TYPES.map((type) => [type, centsToDollars(input.nationalCents[type])]),
  ) as Record<AwardType, number>;
  const byType = {} as FlowsNationalFile["byType"];
  for (const type of FLOW_TYPES) {
    const geography = input.geographyCents[type];
    for (const code of geography.keys()) {
      // A blank code is USAspending's row for awards with no state; it stays in the remainder.
      if (code !== "" && !known.has(code))
        throw new Error(`Unexpected place code ${code} in ${type}`);
    }
    const parts: {
      id: string;
      name: string;
      kind: "state" | "territory" | "foreign" | "unattributed";
      cents: number;
    }[] = [];
    for (const [code, place] of known) {
      // No row means USAspending lists no obligations of this type there; that is a true zero.
      parts.push({ ...place, cents: geography.get(code) ?? 0 });
    }
    parts.sort((a, b) =>
      a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "state" ? -1 : 1,
    );
    parts.push({
      id: "foreign",
      name: "Outside the United States",
      kind: "foreign",
      cents: input.foreignCents[type],
    });
    const national = input.nationalCents[type];
    const located = sumOf(parts.map((part) => part.cents));
    parts.push({
      id: "unattributed",
      name: "No state, territory or country recorded",
      kind: "unattributed",
      cents: national - located,
    });
    const dollars = apportionTo(
      parts.map((part) => part.cents),
      centsToDollars(national),
    );
    byType[type] = parts.map((part, i) => ({
      id: part.id,
      name: part.name,
      kind: part.kind,
      amount: dollars[i]!,
    }));
  }
  return {
    schemaVersion: 1,
    fiscalYear: FISCAL_YEAR,
    period: PERIOD,
    nationalTotals,
    byType,
    ...extra,
  };
}

export interface PlaceInputs {
  id: string;
  kind: "state" | "city";
  name: string;
  population: { year: number; value: number } | null;
  /** Whole-dollar totals per type (already apportioned against the national total for states). */
  typeDollars: Record<FlowType, number>;
  grantsCents: number;
  agencies: CategoryRow[]; // every agency row
  programs: CategoryRow[]; // the largest programs, descending
  recipientCents: Record<Exclude<RecipientGroup, "all_other_recipients">, number>;
  publicHigherEducationCents: number;
}

const ranked = (rows: CategoryRow[], top: number, totalCents: number, totalDollars: number) => {
  const sorted = [...rows]
    .sort((a, b) => b.cents - a.cents || a.code.localeCompare(b.code))
    .slice(0, top);
  const otherCents = totalCents - sumOf(sorted.map((row) => row.cents));
  const dollars = apportionTo([...sorted.map((row) => row.cents), otherCents], totalDollars);
  return {
    // Program names arrive with trailing spaces ("Continuum of Care Program "), and one official
    // title ends "in Hawaii" on every page (QA states-b, cities-a P3): lib/aln.ts.
    rows: sorted.map((row, i) => ({
      code: row.code,
      name: alnDisplayTitle(row.code, row.name),
      amount: dollars[i]!,
    })),
    other: dollars[sorted.length]!,
    total: totalDollars,
  };
};

const shareOf = (cents: number, totalCents: number): number | null => {
  if (totalCents <= 0) return null;
  const share = Math.round((cents / totalCents) * 10000) / 10000;
  return share >= 0 && share <= 1 ? share : null;
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function buildPlace(
  input: PlaceInputs,
  sourceIds: string[],
  notes: string[],
): FlowsPlaceFile {
  const total = sumOf(FLOW_TYPES.map((type) => input.typeDollars[type]));
  const grantsDollars = input.typeDollars.grants;
  const groups = RECIPIENT_GROUPS.filter((g) => g !== "all_other_recipients");
  const govCents = sumOf(
    groups.map((g) => input.recipientCents[g as keyof PlaceInputs["recipientCents"]]),
  );
  const recipientParts = [
    ...groups.map((g) => input.recipientCents[g as keyof PlaceInputs["recipientCents"]]),
    input.grantsCents - govCents,
  ];
  const recipientDollars = apportionTo(recipientParts, grantsDollars);
  const rows = Object.fromEntries(
    RECIPIENT_GROUPS.map((g, i) => [g, recipientDollars[i]!]),
  ) as Record<RecipientGroup, number>;

  const population = input.population?.value ?? null;
  const person = (dollars: number): number | null =>
    population === null ? null : round2(dollars / population);
  return {
    schemaVersion: 1,
    placeId: input.id,
    placeKind: input.kind,
    name: input.name,
    fiscalYear: FISCAL_YEAR,
    period: PERIOD,
    population: input.population,
    byType: { ...input.typeDollars, total },
    perPerson: {
      grants: person(input.typeDollars.grants),
      loans: person(input.typeDollars.loans),
      contracts: person(input.typeDollars.contracts),
      other_financial_assistance: person(input.typeDollars.other_financial_assistance),
      total: person(total),
    },
    grants: {
      total: grantsDollars,
      byAgency: ranked(input.agencies, TOP_AGENCIES, input.grantsCents, grantsDollars),
      byProgram: ranked(input.programs, TOP_PROGRAMS, input.grantsCents, grantsDollars),
      byRecipientType: {
        rows,
        total: grantsDollars,
        stateGovernmentShare: shareOf(input.recipientCents.state_government, input.grantsCents),
        localGovernmentShare: shareOf(input.recipientCents.local_government, input.grantsCents),
        memoPublicHigherEducation: centsToDollars(input.publicHigherEducationCents),
      },
    },
    sourceIds,
    notes,
  };
}
