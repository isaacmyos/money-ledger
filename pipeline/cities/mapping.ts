// The state Census mapping (pipeline/census/mapping.ts), applied to a city government.
//
// Cities use the same item lists, so a city's police or property tax means exactly what a state's
// does. Three things differ, and they are the only additions here:
// - L89 (intergovernmental expenditure to the state government) appears only for local
//   governments. Census counts it in general expenditure, so it goes to "other".
// - Aid from the state (C codes) and from other local governments (D codes) are both real
//   revenue for a city, so neither is outside the basis.
// - Fire protection is a city function, so it is never structurally absent.
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type RevenueSource,
  type Service,
  type SpendingFunction,
} from "../../schema/types.ts";
import {
  DEBT_ITEMS,
  INSURANCE_TRUST_SPENDING_ITEMS,
  LIQUOR_STORE_ITEMS,
  NON_FLOW_ITEMS,
  REVENUE_MAPPING,
  SPENDING_MAPPING,
} from "../census/mapping.ts";

export interface CityField {
  /** Census item codes summed into the field. */
  items: readonly string[];
  /** Outside Census general revenue or expenditure: the field is `outside_basis`. */
  outsideBasis: boolean;
  /** A note for the receipt that only applies to a city government. */
  note?: string;
}

/** Item codes that only local governments report, by the field they belong to. */
export const CITY_ONLY_ITEMS: Partial<Record<`spending.byFunction.${SpendingFunction}`, string[]>> =
  {
    "spending.byFunction.other": ["L89"],
  };

/**
 * Notes that only apply to a city. The general note for each field (what it holds, why a field is
 * outside the basis) is in the shared mapping table the receipt points to.
 */
const CITY_NOTES: Partial<Record<RevenueSource | SpendingFunction, string>> = {
  state_aid: "Aid from the state government (Census does not split it by purpose for cities).",
  local_aid:
    "Payments from other local governments, such as a county or a school district (Census does not split them by purpose for cities).",
  federal_aid: "Aid paid directly by the federal government to the city.",
  k12_education:
    "Spending by school systems that Census counts as part of the city government, and any other K-12 education spending by the city.",
  higher_education:
    "Colleges that Census counts as part of the city government, and scholarships and other education subsidies paid by the city (J19).",
  other:
    "Also includes L89, payments to the state government, an item only local governments report.",
};

function cityField(
  path: string,
  key: RevenueSource | SpendingFunction,
  base: { items: readonly string[]; outsideBasis?: true },
): CityField {
  const extra = (CITY_ONLY_ITEMS as Record<string, string[] | undefined>)[path] ?? [];
  const note = CITY_NOTES[key];
  return {
    items: [...new Set([...base.items, ...extra])],
    outsideBasis: base.outsideBasis === true,
    ...(note ? { note } : {}),
  };
}

export const REVENUE_FIELDS = Object.fromEntries(
  REVENUE_SOURCES.map((k) => [k, cityField(`revenue.bySource.${k}`, k, REVENUE_MAPPING[k])]),
) as Record<RevenueSource, CityField>;

export const SPENDING_FIELDS = Object.fromEntries(
  SPENDING_FUNCTIONS.map((k) => [k, cityField(`spending.byFunction.${k}`, k, SPENDING_MAPPING[k])]),
) as Record<SpendingFunction, CityField>;

export { DEBT_ITEMS };

/** Every code a city's record may contain; anything else stops the build. */
export const KNOWN_ITEMS: ReadonlySet<string> = new Set([
  ...Object.values(REVENUE_FIELDS).flatMap((f) => f.items),
  ...Object.values(SPENDING_FIELDS).flatMap((f) => f.items),
  ...LIQUOR_STORE_ITEMS,
  ...INSURANCE_TRUST_SPENDING_ITEMS,
  ...NON_FLOW_ITEMS,
]);

/**
 * Census's own definitions of the totals, written from the code letters rather than the field
 * lists (Census classification manual, ch. 4 and 6). The run and the tests compare the field
 * sums with these, so an item left out of every field, or put in two, is caught.
 */
const UTILITY_OR_LIQUOR = new Set(["90", "91", "92", "93", "94"]);
export function isGeneralRevenueItem(code: string): boolean {
  const kind = code[0]!;
  if ("TBCDU".includes(kind)) return true;
  return kind === "A" && !UTILITY_OR_LIQUOR.has(code.slice(1));
}
export function isGeneralExpenditureItem(code: string): boolean {
  const kind = code[0]!;
  if ("EFG".includes(kind)) return !UTILITY_OR_LIQUOR.has(code.slice(1));
  if (kind === "I") return code === "I89";
  return "JLMQS".includes(kind);
}

const codes = (prefixes: string, suffixes: string): string[] =>
  prefixes.split("").flatMap((p) => suffixes.split(" ").map((s) => p + s));

/**
 * The city government's own spending (current operations and capital outlay) on each service.
 * Any of these items in a city's record shows the city itself provides the service.
 */
export const SERVICE_ITEMS: Record<Service, readonly string[]> = {
  k12_schools: codes("EFG", "12"),
  higher_education: codes("EFG", "16 18"),
  hospitals: codes("EFG", "36"),
  police: codes("EFG", "62"),
  fire: codes("EFG", "24"),
  corrections: codes("EFG", "04 05"),
  transit: codes("EFG", "94"),
  water_utility: codes("EFG", "91"),
  electric_utility: codes("EFG", "92"),
  sewer: codes("EFG", "80"),
  housing: codes("EFG", "50"),
  public_welfare: codes("EFG", "77 79"),
};

/** The service each spending function pays for, where there is one. */
export const FUNCTION_SERVICE: Partial<Record<SpendingFunction, Service>> = {
  k12_education: "k12_schools",
  higher_education: "higher_education",
  hospitals: "hospitals",
  police: "police",
  fire: "fire",
  corrections: "corrections",
  housing_community_development: "housing",
  public_welfare: "public_welfare",
  sewerage_solid_waste: "sewer",
};
