// Plain words for every field. One place, so the same category is named the same way on every
// page. "list" is the label in a list; "phrase" is the lower-case form used inside a sentence.
import { possessive } from "./names.ts";
import type {
  FederalFunction,
  RevenueSource,
  Scope,
  Service,
  SpendingFunction,
} from "../../schema/types.ts";

export interface Label {
  list: string;
  phrase: string;
}

const l = (list: string, phrase: string): Label => ({ list, phrase });

export const SPENDING_LABELS: Record<SpendingFunction, Label> = {
  k12_education: l("K–12 schools", "K–12 schools"),
  higher_education: l("Colleges and universities", "colleges and universities"),
  public_welfare: l("Public welfare, including Medicaid", "Medicaid and welfare"),
  health: l("Public health", "public health"),
  hospitals: l("Public hospitals", "public hospitals"),
  highways: l("Highways and roads", "highways and roads"),
  transit: l("Transit", "transit"),
  police: l("Police", "police"),
  fire: l("Fire protection", "fire protection"),
  corrections: l("Prisons and corrections", "prisons and corrections"),
  natural_resources: l("Natural resources", "natural resources"),
  parks_recreation: l("Parks and recreation", "parks and recreation"),
  housing_community_development: l(
    "Housing and community development",
    "housing and community development",
  ),
  sewerage_solid_waste: l("Sewers and trash", "sewers and trash"),
  utilities: l("Utilities", "utilities"),
  interest_on_debt: l("Interest on debt", "interest on debt"),
  government_administration: l("Administration and courts", "administration and courts"),
  other: l(
    "Other: airports, libraries, general aid to local governments and more",
    "other services",
  ),
};

export const REVENUE_LABELS: Record<RevenueSource, Label> = {
  property_tax: l("Property taxes", "property taxes"),
  sales_tax: l("General sales taxes", "sales taxes"),
  individual_income_tax: l("Individual income taxes", "income taxes"),
  corporate_income_tax: l("Corporate income taxes", "corporate income taxes"),
  other_taxes: l(
    "Other taxes: fuel, tobacco, oil and gas, licenses and more",
    "fuel, license and other taxes",
  ),
  federal_aid: l("Federal aid paid directly", "federal aid"),
  state_aid: l("Aid from the state", "state aid"),
  local_aid: l("Payments from local governments", "payments from local governments"),
  charges_fees: l("Charges and fees: tuition, tolls and more", "charges and fees"),
  utility_revenue: l("Utility revenue", "utility revenue"),
  insurance_trust_revenue: l("Pension and insurance funds", "pension and insurance funds"),
  other_revenue: l("Other revenue: interest, rents, fines and more", "interest and other revenue"),
};

/**
 * The examples in a revenue label are a state's; a city's taxes, fees and other income are
 * different kinds (Minneapolis's other taxes are lodging, entertainment and franchise taxes).
 */
const CITY_REVENUE_LABELS: Partial<Record<RevenueSource, Label>> = {
  other_taxes: l(
    "Other taxes: hotel, utility, franchise and more",
    "hotel, franchise and other taxes",
  ),
  charges_fees: l("Charges and fees: sewer, trash, parking and more", "charges and fees"),
  other_revenue: l("Other revenue: interest, fines, rents and more", "interest and other revenue"),
};

/**
 * Spending labels written for states that don't fit a city: no city runs Medicaid, and a city
 * runs jails, not prisons.
 */
const CITY_SPENDING_LABELS: Partial<Record<SpendingFunction, Label>> = {
  public_welfare: l("Public welfare and social services", "welfare and social services"),
  corrections: l("Jails and corrections", "jails and corrections"),
  // Census's "other" for a city includes its airport, where it runs one (Dallas, Charlotte).
  other: l("Other: airports, libraries, parking and more", "other services"),
};

export function spendingLabel(fn: SpendingFunction, kind: "state" | "city" | "federal"): Label {
  return (kind === "city" ? CITY_SPENDING_LABELS[fn] : undefined) ?? SPENDING_LABELS[fn];
}

export function revenueLabel(source: RevenueSource, kind: "state" | "city" | "federal"): Label {
  return (kind === "city" ? CITY_REVENUE_LABELS[source] : undefined) ?? REVENUE_LABELS[source];
}

/** Categories that are a source's own catch-all: they always fold into "Everything else". */
export const CATCH_ALL = new Set<string>(["other", "other_revenue"]);

export const FEDERAL_FUNCTION_LABELS: Record<FederalFunction, string> = {
  national_defense: "National defense",
  international_affairs: "International affairs",
  general_science_space_technology: "Science, space and technology",
  energy: "Energy",
  natural_resources_environment: "Natural resources and environment",
  agriculture: "Agriculture",
  commerce_housing_credit: "Commerce and housing credit",
  transportation: "Transportation",
  community_regional_development: "Community and regional development",
  education_training_employment_social_services: "Education, training, jobs and social services",
  health: "Health, including Medicaid",
  medicare: "Medicare",
  income_security: "Income security: food aid, tax credits, federal pensions",
  social_security: "Social Security",
  veterans_benefits_services: "Veterans' benefits and services",
  administration_of_justice: "Justice: courts, law enforcement, prisons",
  general_government: "General government",
  net_interest: "Interest on the debt, net",
  undistributed_offsetting_receipts: "Offsetting receipts",
};

/** Treasury's own name for each budget function, as the Monthly Treasury Statement prints it. */
const TREASURY_FUNCTION_NAMES: Record<FederalFunction, string> = {
  national_defense: "National Defense",
  international_affairs: "International Affairs",
  general_science_space_technology: "General Science, Space, and Technology",
  energy: "Energy",
  natural_resources_environment: "Natural Resources and Environment",
  agriculture: "Agriculture",
  commerce_housing_credit: "Commerce and Housing Credit",
  transportation: "Transportation",
  community_regional_development: "Community and Regional Development",
  education_training_employment_social_services:
    "Education, Training, Employment, and Social Services",
  health: "Health",
  medicare: "Medicare",
  income_security: "Income Security",
  social_security: "Social Security",
  veterans_benefits_services: "Veterans Benefits and Services",
  administration_of_justice: "Administration of Justice",
  general_government: "General Government",
  net_interest: "Net Interest",
  undistributed_offsetting_receipts: "Undistributed Offsetting Receipts",
};

const squash = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");

/**
 * A Treasury function line in the same plain words the rest of the page uses ("Social Security",
 * "Interest on the debt, net"), so the year-to-date list and the annual list never disagree.
 */
export function federalFunctionLabel(treasuryName: string): string {
  const key = (Object.keys(TREASURY_FUNCTION_NAMES) as FederalFunction[]).find(
    (k) => squash(TREASURY_FUNCTION_NAMES[k]) === squash(treasuryName),
  );
  return key === undefined ? sentenceCase(treasuryName) : FEDERAL_FUNCTION_LABELS[key];
}

/** Treasury's receipt lines (Monthly Treasury Statement), in plain words, by line code. */
export const FEDERAL_RECEIPT_LABELS: Record<string, string> = {
  "1.1": "Individual income taxes",
  "1.2": "Corporate income taxes",
  "1.3.1": "Social Security and Medicare payroll taxes",
  "1.3.2": "Unemployment insurance taxes",
  "1.3.3": "Other retirement contributions",
  "1.4": "Excise taxes: fuel, alcohol, tobacco and more",
  "1.5": "Estate and gift taxes",
  "1.6": "Customs duties (tariffs)",
  "1.7": "Other receipts, including Federal Reserve earnings",
};

/** Sentence case for a Treasury line name with no label of its own. */
export function sentenceCase(name: string): string {
  const lower = name.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export const SCOPE_LABELS: Record<Scope, { short: string; who: (name: string) => string }> = {
  state_government: {
    short: "State government",
    who: (name) => `${possessive(name)} state government`,
  },
  state_and_local: {
    short: "State and local",
    who: (name) => `${possessive(name)} state and local governments`,
  },
  city_government: {
    short: "City government",
    who: (name) => `${possessive(name)} city government`,
  },
  federal: { short: "Federal government", who: () => "The federal government" },
};

export const SERVICE_LABELS: Record<Service, string> = {
  k12_schools: "K–12 schools",
  higher_education: "Colleges and universities",
  hospitals: "Hospitals",
  police: "Police",
  fire: "Fire protection",
  corrections: "Jails and corrections",
  transit: "Transit",
  water_utility: "Water utility",
  electric_utility: "Electric utility",
  sewer: "Sewers",
  housing: "Public housing",
  public_welfare: "Public welfare",
};

/** Short definitions for terms readers may not know; the glossary page lists them all. */
export const GLOSSARY: Record<string, { term: string; definition: string }> = {
  "federal-aid-paid-directly": {
    term: "federal aid paid directly",
    definition:
      "Federal money paid straight to the government shown. When federal money reaches a city or other local government through the state, such as most highway, Medicaid and school money, Census counts it as aid from the state instead, so a city can show none here and still receive federal money.",
  },
  "general-spending": {
    term: "general spending",
    definition:
      "The Census Bureau's measure of what governments spend on public services. It leaves out utilities, liquor stores and pension and insurance funds, which some governments run as businesses, so every state is counted the same way.",
  },
  "general-revenue": {
    term: "general revenue",
    definition:
      "Taxes, aid from other governments, fees and other income for public services. It leaves out utility, liquor store and pension fund income.",
  },
  "debt-outstanding": {
    term: "debt outstanding",
    definition:
      "Everything a government owed on its bonds and other borrowing at the end of the fiscal year, including debt of any utilities or transit systems it runs. It doesn't include promises like future pensions.",
  },
  "debt-held-by-the-public": {
    term: "debt held by the public",
    definition:
      "What the federal government owes to investors, including foreign governments and the Federal Reserve. It leaves out what it owes its own trust funds, such as Social Security's.",
  },
  "net-outlays": {
    term: "net outlays",
    definition:
      "Federal spending after subtracting money that flows back in from the public, such as Medicare premiums. It is the basis of the official budget totals.",
  },
  obligation: {
    term: "obligated",
    definition:
      "Committed by a federal agency in a contract, grant or loan. It isn't the same as cash paid out in that year.",
  },
  "single-audit": {
    term: "single audit",
    definition:
      "The yearly audit of a government's federal awards, required once it spends a set amount of them in a year: $1 million for fiscal years starting in October 2024 or later, $750,000 before. It is due within nine months of the fiscal year's end and is filed with the Federal Audit Clearinghouse.",
  },
  finding: {
    term: "finding",
    definition:
      "A problem an auditor reports in a government's federal programs, with a reference number such as 2025-001. It states what the auditor found, the rule involved and a recommendation. A finding is the auditor's statement, and the government's response is in the same report. The short summaries on this site are cut from the auditor's own description, not written by anyone else.",
  },
  "material-weakness": {
    term: "material weakness",
    definition:
      "The most serious kind of problem an auditor reports in a government's controls: its procedures could let a significant breach of the rules go uncaught. It is about the procedures, and isn't by itself a finding that money was lost.",
  },
  "significant-deficiency": {
    term: "significant deficiency",
    definition:
      "A problem in a government's controls that is less serious than a material weakness but important enough for the auditor to report.",
  },
  "questioned-costs": {
    term: "questioned costs",
    definition:
      "Spending the auditor couldn't confirm was allowed, because it broke a rule or wasn't documented. It isn't a finding of fraud. The federal agency decides later whether any money must be repaid.",
  },
  "repeat-finding": {
    term: "repeat finding",
    definition:
      "A problem the auditor reported in an earlier audit that was still present. The finding names the earlier one's reference number.",
  },
  "modified-opinion": {
    term: "modified opinion",
    definition:
      "The auditor's opinion on whether a federal program followed the rules was qualified or adverse, rather than clean, because of this finding.",
  },
  "census-estimate": {
    term: "Census estimate",
    definition:
      "When a government doesn't answer part of the Census Bureau's annual finance survey, Census fills in those items with its own estimates, from the government's earlier reports or from similar governments, so its national totals are complete. An estimate isn't what the government reported, and it can miss large one-time spending such as construction.",
  },
  acfr: {
    term: "annual comprehensive financial report",
    definition:
      "A government's audited yearly financial statements (ACFR for short, formerly the CAFR), with an independent auditor's opinion. It covers every fund, so its totals differ from Census's general spending and revenue.",
  },
  uei: {
    term: "Unique Entity ID",
    definition:
      "The 12-character ID (UEI) the federal government gives every organization that receives federal awards, registered in SAM.gov, the System for Award Management. It is how USAspending and the Federal Audit Clearinghouse tell recipients apart.",
  },
  "fiscal-year": {
    term: "fiscal year",
    definition:
      "A government's budget year, named for the year it ends. Most states' fiscal 2024 ran from July 2023 to June 2024; the federal one runs October to September.",
  },
};
