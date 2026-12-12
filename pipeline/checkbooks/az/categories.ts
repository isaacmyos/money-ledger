// Arizona's object codes (AFIS "category level 3", with level 1 and 2 as their groups) mapped onto
// the shared "what they bought" categories. First match wins. Arizona's chart of accounts already
// splits aid by recipient (6811 counties, 6821 cities, 6832 school districts, 6842 charter schools,
// 6841 other organizations, 6855 medical providers, 6861 public assistance), so codes decide almost
// everything; the agency decides only where one code serves several purposes.
//
// The FY2019 and FY2020 files carry no codes, only the three names. run.ts gives those rows the
// code that the same three names carry in the other years; the name rules at the end catch the
// rest.
import type { CategoryRule } from "../lib/category-map.ts";

const UNIVERSITIES = /UNIVERSITY|BOARD OF REGENTS/;

export const AZ_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "az-retirement-contributions",
    category: "pensions",
    when: { codeRanges: [[6150, 6169]] },
    note: "Employer contributions to the Arizona State Retirement System, the Public Safety Personnel Retirement System, the Corrections Officer and Elected Officials plans (as Connecticut's contributions are). Pension benefits themselves are paid by the retirement systems outside AFIS.",
  },
  {
    id: "az-employee-insurance",
    category: "insurance_and_claims",
    when: { codeRanges: [[6112, 6119]] },
    note: "Employer health, dental, life and disability insurance, unemployment and workers' compensation charges for employees",
  },
  {
    id: "az-self-insurance-and-risk",
    category: "insurance_and_claims",
    when: { codeRanges: [[7110, 7149]] },
    note: "The Department of Administration's self-insured employee health plan (claims, pharmacy claims, premiums, fees), risk management charges, liability and property claims, workers' compensation benefits and the premium tax on social-program insurance",
  },
  {
    id: "az-industrial-commission-claimants",
    category: "insurance_and_claims",
    when: { codes: ["7572"] },
    note: "Industrial Commission payments to workers' compensation claimants (names withheld by the state)",
  },
  {
    id: "az-pay",
    category: "agency_operations",
    when: { codeRanges: [[6000, 6099]] },
    note: "Salaries, wages, overtime and leave: payroll totals by agency and object, never by person (the payee on these lines is N/A)",
  },
  {
    id: "az-employee-related",
    category: "agency_operations",
    when: { codeRanges: [[6100, 6199]] },
    note: "FICA taxes and personnel, IT and sick-leave pro rata charges",
  },
  {
    id: "az-debt-service",
    category: "debt_payments",
    when: { codeRanges: [[8600, 8699]] },
    note: "Principal and interest on bonds and certificates of participation",
  },
  {
    id: "az-lease-interest",
    category: "debt_payments",
    when: { codeRanges: [[8700, 8799]] },
    note: "Lease and subscription interest recorded under GASB 87 and 96",
  },
  {
    id: "az-university-distributions",
    category: "higher_education",
    when: { codes: ["7491"] },
    note: "State appropriations distributed to Arizona State University, the University of Arizona and Northern Arizona University (recorded under each university as the paying agency)",
  },
  {
    id: "az-community-colleges",
    category: "higher_education",
    when: { codes: ["6833"] },
  },
  {
    id: "az-regents-aid",
    category: "higher_education",
    when: { codeRanges: [[6800, 6899]], agency: UNIVERSITIES },
    note: "Aid paid by the Board of Regents and the universities (financial aid trust, university programs)",
  },
  {
    id: "az-medical-providers",
    category: "medical_care",
    when: { codeRanges: [[6851, 6859]] },
    note: "Payments to providers for medical, hospital, drug and other health services: AHCCCS (Arizona's Medicaid agency) capitation and claims, less drug rebates; also the Department of Health Services' and Child Safety's medical payments",
  },
  {
    id: "az-ahcccs-recoveries",
    category: "medical_care",
    when: { codes: ["6860"], agency: /AHCCCS/ },
    note: "AHCCCS expenditure recoveries (negative)",
  },
  {
    id: "az-transfers-out",
    category: "transfers_within_government",
    when: { codeRanges: [[9100, 9199]] },
    note: "Operating, indirect-cost and federal transfers to other state funds and agencies, which spend the money again",
  },
  {
    id: "az-cost-allocation",
    category: "transfers_within_government",
    when: { codeRanges: [[9000, 9099]] },
    note: "Cost allocation and indirect cost charges between state accounts (they net to nearly zero)",
  },
  {
    id: "az-intrastate-distributions",
    category: "transfers_within_government",
    when: { codes: ["6843", "7494", "7561"] },
    note: "Interagency aid transfers, other intrastate distributions and surplus property distributed to state agencies",
  },
  {
    id: "az-aid-to-schools",
    category: "aid_to_schools",
    when: { codes: ["6832", "6842"] },
    note: "Aid to public primary and secondary schools and districts, and to charter schools (Department of Education, School Facilities Board)",
  },
  {
    id: "az-aid-to-local-governments",
    category: "aid_to_local_governments",
    when: { codes: ["6811", "6821", "6831"] },
    note: "Aid to counties, municipalities and other governments (highway user revenue shares paid by the Department of Transportation, court and health aid)",
  },
  {
    id: "az-aid-to-organizations",
    category: "grants_to_organizations",
    when: { codes: ["6841", "6849"] },
  },
  {
    id: "az-aid-to-individuals",
    category: "aid_to_individuals",
    when: { codeRanges: [[6800, 6899]] },
    note: "Direct public assistance (cash, foster care, child care), social services, rental assistance, education and training aid, services paid on behalf of individuals",
  },
  {
    id: "az-capital",
    category: "construction",
    when: { codeRanges: [[8100, 8499]] },
    note: "Land, buildings, highways and other infrastructure, construction in progress and capital equipment",
  },
  {
    id: "az-professional-services",
    category: "contractors_and_it",
    when: { codeRanges: [[6200, 6299]] },
    note: "Professional and outside services: engineering, legal, financial, temporary staff, contracted prison operations and inmate medical care, and other contracted services",
  },
  {
    id: "az-it-services",
    category: "contractors_and_it",
    when: { codeRanges: [[7150, 7179]] },
    note: "Information technology and telecommunication services",
  },
  {
    id: "az-software-support",
    category: "contractors_and_it",
    when: { codes: ["7270"] },
  },
  {
    id: "az-judgments",
    category: "other",
    when: { codeRanges: [[7571, 7577]] },
    note: "Judgments, restitution and settlements",
  },
  {
    id: "az-lottery-prizes",
    category: "other",
    when: { codes: ["7422"] },
    note: "Lottery prizes",
  },
  {
    id: "az-losses-and-closing",
    category: "other",
    when: { codes: ["7431", "7581", "7912", "9999"] },
    note: "Losses on sales of assets, bad debt, depreciation and the year-end master closing object",
  },
  {
    id: "az-adjustment-codes",
    category: "other",
    when: { codeRanges: [[9200, 9299]] },
    note: "In-kind efforts and revenue credits (tiny adjustment objects)",
  },
  {
    id: "az-retired-codes",
    category: "other",
    when: { codes: ["5010", "747", "CONV"] },
    note: "Objects of the FY2018 chart-of-accounts cleanup and the FY2021 conversion (zero or near zero)",
  },
  {
    id: "az-operations",
    category: "agency_operations",
    when: {
      codeRanges: [
        [6500, 6799],
        [7000, 7599],
        [8500, 8599],
      ],
    },
    note: "Travel, food, rent, utilities, repairs, supplies, postage, printing, advertising, lottery commissions, inmate pay and non-capital equipment",
  },
  // Rows without a code (FY2019 and FY2020) whose names appear in no coded year.
  {
    id: "az-name-pay",
    category: "agency_operations",
    when: { program: /^(PERSONAL SERVICES|TRAVEL|FOOD|NON-CAPITAL EQUIPMENT) / },
  },
  {
    id: "az-name-employee-insurance",
    category: "insurance_and_claims",
    when: { program: /^EMPLOYEE RELATED EXPENDITURES \| INSURANCE$/ },
  },
  {
    id: "az-name-employee-retirement",
    category: "pensions",
    when: { program: /^EMPLOYEE RELATED EXPENDITURES \| RETIREMENT/ },
  },
  {
    id: "az-name-employee-related",
    category: "agency_operations",
    when: { program: /^EMPLOYEE RELATED EXPENDITURES / },
  },
  {
    id: "az-name-professional",
    category: "contractors_and_it",
    when: { program: /^PROFESSIONAL AND OUTSIDE SERVICES / },
  },
  {
    id: "az-name-capital",
    category: "construction",
    when: { program: /^CAPITAL (OUTLAY|EQUIPMENT) / },
  },
  {
    id: "az-name-debt",
    category: "debt_payments",
    when: { program: /^DEBT SERVICE / },
  },
  {
    id: "az-name-transfers",
    category: "transfers_within_government",
    when: { program: /^(TRANSFERS OUT|COST ALLOCATION AND INDIRECT COSTS) / },
  },
  {
    id: "az-name-insurance",
    category: "insurance_and_claims",
    when: { program: /^OTHER OPERATING EXPENDITURES \| INSURANCE AND RELATED CHARGES$/ },
  },
  {
    id: "az-name-it",
    category: "contractors_and_it",
    when: { program: /^OTHER OPERATING EXPENDITURES \| INFORMATION TECHNOLOGY SERVICES$/ },
  },
  {
    id: "az-name-operations",
    category: "agency_operations",
    when: { program: /^OTHER OPERATING EXPENDITURES / },
  },
];
