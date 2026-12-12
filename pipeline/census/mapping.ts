// Census item codes -> the site's revenue sources and spending functions.
//
// Basis: Census "general revenue" and "general expenditure". General revenue excludes utility,
// liquor store and insurance trust (pension, unemployment, workers' compensation) revenue. General
// expenditure is direct general expenditure plus intergovernmental expenditure, so a state's aid to
// its school districts counts as its K-12 spending. The item lists follow Census's own
// aggregation (Finance_Aggregate_Lines_<year>.xlsx in the 2017-2021 unit-file zips), and the
// judgment calls are explained in docs/census-mapping.md.
//
// Every item code that appears in a file for a state or state-and-local total must be listed in
// exactly one place below (a field, LIQUOR_STORE_ITEMS or NON_FLOW_ITEMS), or the build fails.
import type { MappingFile } from "../../schema/mappings.ts";
import type { RevenueSource, SpendingFunction } from "../../schema/types.ts";

export type CensusScope = "state_government" | "state_and_local";

export interface FieldMapping {
  /** Census item codes summed into the field. */
  items: readonly string[];
  /**
   * Outside the general basis in every scope: the field is `outside_basis`, and its items are left
   * out of the totals. The items are still listed so a reader can find them.
   */
  outsideBasis?: true;
  /** Scopes whose accounting leaves the field out (transfers Census removes): `outside_basis`. */
  outsideBasisIn?: readonly CensusScope[];
  /** Scopes where the government doesn't do this at all: `not_applicable`. */
  notApplicableIn?: readonly CensusScope[];
  /** Shown with the receipt. */
  note?: string;
}

export type FieldTreatment = "in_basis" | "outside_basis" | "not_applicable";

export function fieldTreatment(m: FieldMapping, scope: CensusScope): FieldTreatment {
  if (m.outsideBasis || (m.outsideBasisIn ?? []).includes(scope)) return "outside_basis";
  if ((m.notApplicableIn ?? []).includes(scope)) return "not_applicable";
  return "in_basis";
}

const codes = (prefixes: string, suffixes: string): string[] =>
  prefixes.split("").flatMap((p) => suffixes.split(" ").map((s) => p + s));

export const REVENUE_MAPPING: Record<RevenueSource, FieldMapping> = {
  property_tax: { items: ["T01"] },
  sales_tax: {
    items: ["T09"],
    note: "General sales and gross receipts taxes only; taxes on fuel, tobacco, alcohol and other selected sales are in other taxes.",
  },
  individual_income_tax: { items: ["T40"] },
  corporate_income_tax: { items: ["T41"] },
  other_taxes: {
    items: codes("T", "10 11 12 13 14 15 16 18 19 20 21 22 23 24 25 27 28 29 50 51 53 99"),
  },
  federal_aid: { items: codes("B", "01 21 22 30 42 43 46 50 54 59 79 80 89 91 92 93 94") },
  state_aid: {
    items: codes("C", "21 30 42 46 50 79 80 89 91 92 93 94"),
    outsideBasisIn: ["state_government", "state_and_local"],
    note: "Aid from the state government is revenue only for local governments. In state-and-local totals Census removes it as a transfer within the state.",
  },
  local_aid: {
    items: codes("D", "21 30 42 46 50 79 80 89 91 92 93 94"),
    outsideBasisIn: ["state_and_local"],
    note: "Payments from local governments to the state. In state-and-local totals Census removes them as a transfer within the state.",
  },
  charges_fees: {
    items: codes("A", "01 03 09 10 12 16 18 21 36 44 45 50 54 56 59 60 61 80 81 87 89"),
    note: "Census current charges: tuition, hospital fees, tolls, sewer and trash fees and similar. Utility and liquor store sales are not included.",
  },
  utility_revenue: {
    items: codes("A", "91 92 93 94"),
    outsideBasis: true,
    note: "Water, electric, gas and transit utility revenue is outside Census general revenue.",
  },
  insurance_trust_revenue: {
    items: [...codes("X", "01 02 05 08 30 50 62 71"), ...codes("Y", "01 02 04 11 12 51 52")],
    outsideBasis: true,
    note: "Pension, unemployment and workers' compensation fund revenue (including investment gains) is outside Census general revenue.",
  },
  other_revenue: {
    items: codes("U", "01 11 20 21 30 40 41 50 95 99"),
    note: "Census miscellaneous general revenue: interest earnings, special assessments, sale of property, fines, rents, royalties, donations, net lottery revenue and other.",
  },
};

// E = current operations, F = construction, G = other capital outlay (until 2021), I = interest,
// J = assistance and subsidies, M/Q = aid to local governments and school districts, S = payments
// to the federal government.
export const SPENDING_MAPPING: Record<SpendingFunction, FieldMapping> = {
  k12_education: {
    items: [...codes("EFG", "12"), "M12", "Q12"],
    note: "Elementary and secondary education, including state aid to school districts.",
  },
  higher_education: {
    items: [...codes("EFG", "16 18"), "M18", "Q18", "J19"],
    note: "Includes Census 'scholarships and other subsidies' (J19), most of which is state student aid.",
  },
  public_welfare: {
    items: [
      ...codes("E", "74 75 77 79"),
      ...codes("FG", "77 79"),
      "J67",
      "J68",
      "M67",
      "M68",
      "M79",
      "S67",
    ],
    note: "Includes Medicaid and other vendor payments, cash assistance, welfare institutions, and state payments to the federal government for Medicare drug costs (S67).",
  },
  health: {
    items: [...codes("EFG", "32"), "F27", "G27", "M32"],
    note: "Public health; Census files capital outlay codes F27 and G27 under health.",
  },
  hospitals: { items: [...codes("EFG", "36"), "M36"] },
  highways: { items: [...codes("EFG", "44 45"), "M44"] },
  transit: {
    items: codes("EFGI", "94"),
    outsideBasis: true,
    note: "Census classes transit systems as utilities, outside general expenditure. Aid to local transit systems (M94, through 2021) is in other.",
  },
  police: { items: [...codes("EFG", "62"), "M62"] },
  fire: {
    items: codes("EFG", "24"),
    notApplicableIn: ["state_government"],
    note: "Census records fire protection only for local governments; state wildfire spending is in natural resources.",
  },
  corrections: { items: [...codes("EFG", "04 05"), "M04", "M05"] },
  natural_resources: { items: [...codes("EFG", "54 55 56 59"), "M59"] },
  parks_recreation: { items: [...codes("EFG", "61"), "M61"] },
  housing_community_development: { items: [...codes("EFG", "50"), "M50"] },
  sewerage_solid_waste: { items: [...codes("EFG", "80 81"), "M80", "M81"] },
  utilities: {
    items: codes("EFGI", "91 92 93"),
    outsideBasis: true,
    note: "Water, electric and gas utility spending is outside Census general expenditure. Aid to local water utilities (M91, through 2021) is in other.",
  },
  interest_on_debt: {
    items: ["I89"],
    note: "Interest on general debt; utility debt interest is outside the general basis.",
  },
  government_administration: {
    items: [...codes("EFG", "23 25 26 29 31"), "E27", "M23", "M25", "M29"],
    note: "Financial administration, judicial and legal, general public buildings and other governmental administration.",
  },
  other: {
    items: [
      ...codes("EFG", "01 03 21 22 52 60 66 85 87 89"),
      "J85",
      ...codes("M", "01 21 30 52 60 66 87 89 91 94"),
      "S89",
      // Payments to the state government: only local governments report it (cities use this map).
      "L89",
    ],
    note: "Airports, ports, parking, libraries, other education, employment security administration, veterans' services, protective inspection, general support aid to local governments, payments to the state government (local governments only), other and unallocable spending.",
  },
};

/** Id of the mapping table written to data/mappings/<id>.json and cited by receipts. */
export const MAPPING_ID = "census-general";

/** Field path -> item codes and note: the table receipts point to instead of repeating both. */
export function mappingTable(): MappingFile {
  const table: MappingFile = {};
  const add = (path: string, m: FieldMapping) => {
    table[path] = { items: [...m.items], ...(m.note ? { note: m.note } : {}) };
  };
  for (const [key, m] of Object.entries(REVENUE_MAPPING)) add(`revenue.bySource.${key}`, m);
  for (const [key, m] of Object.entries(SPENDING_MAPPING)) add(`spending.byFunction.${key}`, m);
  return table;
}

/** Liquor store revenue and spending: outside the general basis and not a schema field. */
export const LIQUOR_STORE_ITEMS: readonly string[] = ["A90", ...codes("EFG", "90")];

/** Insurance trust spending: outside the general basis (benefits are not a schema field). */
export const INSURANCE_TRUST_SPENDING_ITEMS: readonly string[] = [
  ...codes("X", "11 12 40 80"),
  ...codes("Y", "05 06 14 53"),
];

/** Stocks rather than flows: debt, cash and securities, and exhibit lines. */
export const NON_FLOW_ITEMS: readonly string[] = [
  ...["19T", "19U", "24T", "29U", "34T", "39U", "44T", "49U", "61V", "64V"],
  ...codes("W", "01 31 61"),
  ...codes("X", "21 42 44 47"),
  ...codes("Y", "07 08 21 61"),
  ...codes("Z", "00 01 77 78"),
];

/** Debt outstanding at the end of the fiscal year: long-term (incl. private-purpose) and short-term. */
export const DEBT_ITEMS: readonly string[] = ["44T", "49U", "64V"];

/** The field that absorbs Census's rounding differences so the parts add up to the published total. */
export const REVENUE_REMAINDER: RevenueSource = "other_revenue";
export const SPENDING_REMAINDER: SpendingFunction = "other";

/**
 * Published summary lines, by their number in Table 1 (<yy>slsstab1*.xlsx) and their AGG_DESC code
 * in GS00LOCALFIN, which list the same lines.
 */
export interface PublishedLine {
  table: number;
  gs00: string;
  label: string;
}

export const LINES = {
  generalRevenue: { table: 2, gs00: "LF0002", label: "General revenue" },
  intergovernmentalExpenditure: {
    table: 55,
    gs00: "LF0092",
    label: "Intergovernmental expenditure",
  },
  directGeneralExpenditure: { table: 66, gs00: "LF0103", label: "Direct general expenditure" },
  debtOutstanding: { table: 125, gs00: "LF0231", label: "Debt outstanding" },
} as const satisfies Record<string, PublishedLine>;

/**
 * Published sub-lines whose Census definition is a known set of items. The reconciliation test
 * checks each against our item sums, which catches parsing slips and code-list drift.
 */
export const CROSS_CHECKS: readonly (PublishedLine & { items: readonly string[] })[] = [
  {
    table: 4,
    gs00: "LF0004",
    label: "From federal government",
    items: REVENUE_MAPPING.federal_aid.items,
  },
  {
    table: 8,
    gs00: "LF0008",
    label: "Taxes",
    items: ["T01", "T09", "T40", "T41", ...REVENUE_MAPPING.other_taxes.items],
  },
  { table: 9, gs00: "LF0009", label: "Property tax", items: ["T01"] },
  { table: 11, gs00: "LF0011", label: "General sales tax", items: ["T09"] },
  { table: 18, gs00: "LF0023", label: "Individual income tax", items: ["T40"] },
  { table: 19, gs00: "LF0024", label: "Corporate income tax", items: ["T41"] },
  {
    table: 23,
    gs00: "LF0041",
    label: "Current charges",
    items: REVENUE_MAPPING.charges_fees.items,
  },
  {
    table: 38,
    gs00: "LF0059",
    label: "Miscellaneous general revenue",
    items: REVENUE_MAPPING.other_revenue.items,
  },
  {
    table: 73,
    gs00: "LF0113",
    label: "Elementary and secondary education (direct)",
    items: codes("EFG", "12"),
  },
  { table: 81, gs00: "LF0129", label: "Hospitals (direct)", items: codes("EFG", "36") },
  { table: 86, gs00: "LF0141", label: "Highways (direct)", items: codes("EFG", "44 45") },
  { table: 92, gs00: "LF0153", label: "Police protection (direct)", items: codes("EFG", "62") },
  { table: 110, gs00: "LF0192", label: "Interest on general debt", items: ["I89"] },
];
