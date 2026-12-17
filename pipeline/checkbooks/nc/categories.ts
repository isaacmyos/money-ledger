// North Carolina's accounts (NCAS / NCFS account titles, "account_description", with their account
// group, "Major_Category_of_spending") mapped onto the shared "what they bought" categories. First
// match wins. Accounts are matched by their exact title as the files print it (cut at 28
// characters). The files record no payee type, so grant accounts are split by budget code
// (`program`: "<budget code> / <fund>") and by the payee kind derived from the payee's name
// (ncPayeeKind below): payments to a state agency are transfers, to a county, city or other public
// body aid to local governments. The state's own "GOV" grant accounts (GOV FORMULA GRANTS and so
// on) are its accounts for grants to governmental units.
import type { CategoryRule } from "../lib/category-map.ts";
import { nameKey } from "../../../shared/names.ts";
import { looksGovernmental } from "../lib/person.ts";
import { NC_BULK_LABELS, NC_PRIVACY, NC_WITHHELD_LABELS } from "./config.ts";

/** Payee kinds used by the grant rules; "" when the name says nothing. */
export type NcPayeeKind = "pooled" | "withheld" | "state_agency" | "college" | "government" | "";

const COLLEGE =
  /\bUNIVERSITY\b|^UNC\b|\bCOMMUNITY COLL|\bCOMM COLLEGE\b|\bTECHNICAL COLLEGE\b|\bTECH COMMUNITY COLLEGE\b|\bCOLLEGE\b/;

const STATE_AGENCY =
  /^(?:THE )?(?:NC|N C|NORTH CAROLINA|STATE OF NORTH CAROLINA)\b.*\b(?:DEPT|DEPARTMENT|DIV|DIVISION|OFFICE|OFC|COMMISSION)\b|^(?:DEPT|DEPARTMENT|OFC|OFFICE) OF\b|^DHHS\b|^INFORMATION TECHNOLOGY SERVICE$/;

/** What the payee's name says it is, for the grant rules only (never shown). */
export function ncPayeeKind(rawName: string): NcPayeeKind {
  const name = rawName.replace(/\s+/g, " ").trim().toUpperCase();
  const key = nameKey(name);
  if (NC_BULK_LABELS.some((l) => nameKey(l) === key)) return "pooled";
  if (NC_WITHHELD_LABELS.some((l) => nameKey(l) === key)) return "withheld";
  if (STATE_AGENCY.test(name)) return "state_agency";
  // The reviewed lists win over the name's words, as they do for the payee rows.
  if (NC_PRIVACY.knownOrganizations.has(key)) return "";
  if (COLLEGE.test(name)) return "college";
  if (NC_PRIVACY.knownGovernments?.has(key) || looksGovernmental(name)) return "government";
  return "";
}

const PUBLIC_ASSISTANCE = ["PUBLIC ASSISTANCE/ENTITLEMEN", "PUB ASSIST/ENTITLE PAY"];

/** Grant accounts, by title, and the uncoded aid-and-grant account numbers (5361-5366). */
const GRANT_ACCOUNTS = [
  "STATUTORY DISTRIBUTIONS",
  "GOV STATUTORY DISTRIBUTNS",
  "OTHER AIDS AND GRANTS",
  "GOV OTHER AIDS & GRANTS",
  "DISCRETIONARY GRANTS",
  "GOV DISCRETIONARY GRANTS",
  "FORMULA GRANTS",
  "GOV FORMULA GRANTS",
  "DIRECTED GRANTS",
  "GOV DIRECTED GRANTS",
  "COST REIMBURSEMENTS",
  "GOV COST REIMBURSEMNTS",
  "5361CT",
  "5362F1",
  "5364A1",
  "5364CC",
  "536639",
  "536640",
  "536641",
  "5366AH",
  "5366AU",
];
const GOV_GRANT_ACCOUNTS = GRANT_ACCOUNTS.filter((c) => c.startsWith("GOV "));

/** Account numbers printed without a title outside the aid-and-grant range. */
const UNCODED_OTHER = [
  "535971",
  "535935",
  "535972",
  "535315",
  "535327",
  "533370",
  "53620E",
  "53651W",
];

const BEHAVIORAL_HEALTH = /MENTAL HEALTH|DMH\/DD\/SAS/;

export const NC_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "nc-pension-benefits",
    category: "pensions",
    when: {
      codes: [
        "PENSION FUND PAYMENTS",
        "OTHER PENSION/SUPPLEMENTS",
        "LEO SEPARATION ALLOWANCE",
        "DIS CLAIM-DEATH BENEFITS",
        "LONG TERM DISAB PAYMENTS",
      ],
    },
    note: "Pension, death and disability benefits paid by the Treasurer's retirement systems (budget codes 63423-63431, the Disability Income Plan), and law enforcement officers' separation allowance",
  },
  {
    id: "nc-insurance-claims",
    category: "insurance_and_claims",
    when: {
      codes: [
        "PHARMACY CLAIM PAYMENTS",
        "MEDICAL CLAIM PAYMENTS",
        "INSURANCE EXTENDED COVER",
        "FIRE LOSS CLAIM PAYMENTS",
        "UNEMP COMP PAYMENTS",
        "REIMB-ST DISB PAYMENTS",
        "PENSIONS & BENEFIT CLAIM PAY",
      ],
    },
    note: "State Health Plan pharmacy and medical claims, the state's property and public school insurance funds, and unemployment compensation for school employees",
  },
  {
    id: "nc-insurance-fund-services",
    category: "insurance_and_claims",
    when: { codes: ["OTHER SERVICES"], program: /STATE HEALTH PLAN|INSURANCE - TRUST/ },
    note: "Other services bought by the State Health Plan and the Department of Insurance's insurance trust funds (largely premiums to insurers)",
  },
  {
    id: "nc-debt-service",
    category: "debt_payments",
    when: { codes: ["DEBT SERVICE", "INTERST EXP-CASH MGMT ACT"] },
  },
  {
    id: "nc-loans",
    category: "debt_payments",
    when: { codes: ["GOV LOANS"] },
    note: "Loans made, mostly from the clean water and drinking water revolving loan funds to local governments",
  },
  {
    id: "nc-medicaid",
    category: "medical_care",
    when: { codes: PUBLIC_ASSISTANCE, program: /MEDICAL ASSISTANCE/ },
    note: "Public assistance paid from DHHS's Medical Assistance (Medicaid) budget code",
  },
  {
    id: "nc-behavioral-health-assistance",
    category: "medical_care",
    when: {
      codes: [...PUBLIC_ASSISTANCE, ...GRANT_ACCOUNTS, "53690P"],
      program: BEHAVIORAL_HEALTH,
    },
    note: "DHHS mental health, developmental disabilities and substance use services, paid mostly to the regional behavioral health managed care organizations (LME/MCOs)",
  },
  {
    id: "nc-public-assistance",
    category: "aid_to_individuals",
    when: { codes: [...PUBLIC_ASSISTANCE, "5361IS"] },
    note: "Other public assistance: vocational rehabilitation, social services, services for the blind and deaf, child care, aging and public health programs",
  },
  {
    id: "nc-scholarships",
    category: "aid_to_individuals",
    when: {
      codes: ["TEACHERS SCHOLARSHIPS", "EDUC AWAR-APPROP GRANTS", "EDUCATIONAL AWARDS & SCHOLAR"],
    },
  },
  {
    id: "nc-grants-to-state-agencies",
    category: "transfers_within_government",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^state_agency$/ },
    note: "Grants paid to another state agency, which spends them again",
  },
  {
    id: "nc-grants-public-instruction",
    category: "aid_to_schools",
    when: { codes: GRANT_ACCOUNTS, program: /^PUBLIC INSTRUCTION\b/ },
    note: "The Department of Public Instruction's distributions and grants, mostly to school districts and charter schools",
  },
  {
    id: "nc-grants-to-colleges",
    category: "higher_education",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^college$/ },
    note: "Grants paid to universities and colleges (most of them the UNC System's universities and the community colleges)",
  },
  {
    id: "nc-grants-community-colleges",
    category: "higher_education",
    when: { codes: GRANT_ACCOUNTS, program: /COMMUNITY COLLEGE/ },
    note: "The Community College System Office's grants to the community colleges (Connect NC bond projects and others)",
  },
  {
    id: "nc-grants-to-governments",
    category: "aid_to_local_governments",
    when: { codes: GOV_GRANT_ACCOUNTS },
    note: "The state's accounts for grants to governmental units",
  },
  {
    id: "nc-grants-government-payee",
    category: "aid_to_local_governments",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^government$/ },
  },
  {
    id: "nc-grants-other",
    category: "grants_to_organizations",
    when: { codes: GRANT_ACCOUNTS },
  },
  {
    id: "nc-uncoded-to-state-agencies",
    category: "transfers_within_government",
    when: { codes: UNCODED_OTHER, payeeType: /^state_agency$/ },
  },
  {
    id: "nc-uncoded-to-governments",
    category: "aid_to_local_governments",
    when: { codes: UNCODED_OTHER, payeeType: /^government$/ },
    note: "Account numbers printed without a title, paid to counties and other public bodies (the Tennessee Valley Authority reserve distributions to western counties)",
  },
  {
    id: "nc-uncoded-other",
    category: "other",
    when: { codes: UNCODED_OTHER },
    note: "Account numbers printed without a title (farm commodity assessments passed to growers' associations, State Fair payments and similar)",
  },
  {
    id: "nc-capital",
    category: "construction",
    when: {
      codes: [
        "BUILDINGS - CONSTRUCTED",
        "BUILDINGS - PURCHASED",
        "BLDG-PLANNING EXPENSES",
        "LAND",
        "LEGAL&RECORDING FEES-LAND",
        "EASEMENTS",
        "OTHER STRUCTURES AND IMPROVE",
        "OTH STR-CONSLTNT CONTRACT",
        "OTH STR-DEMOLITION CONTR",
        "OTH STR-COMM CABLE CON",
        "EQUIPMENT",
        "FURN-RESIDENTIAL",
        "IT SECURITY EQUIPMENT",
        "VIDEO TRANSMISSION EQUIP",
        "MAINFRAME EQUIPMENT",
      ],
    },
    note: "Buildings, land, other structures and capital equipment",
  },
  {
    id: "nc-it-services",
    category: "contractors_and_it",
    when: {
      codes: [
        "COMMUNICATIONS AND DATA PROC",
        "MANAGED SERVER SVCS",
        "DATA WIRING SVC CHRG",
        "MANAGED DESKTOP SVCS",
        "ELECTRONIC SERVICES",
        "EMAIL AND CALENDARING",
        "TELEPHONE WIRING SVC CHRG",
        "BUNDLED VOICE/DATA",
        "VIDEO TRANSMISSION CHARGE",
        "APPLICATION DEVELOPMENT",
        "IT PROJ MGMT ANLYSIS SVCS",
        "WAN SUPPORT SERVICES",
        "MANAGE SERVER SUPPORT SVC",
        "MAINFRAME SUPPORT SVC",
        "PC/PRINTER SUPPORT SVC",
        "VIDEO TRANSMISSN SUPPORT",
        "IT SEAT MANAGEMENT SVC",
        "MAINT AGREE-MAINFRME SFTW",
        "MAINT AGREE-PC SOFTWARE",
        "MAINT AGRMT-WAN EQUIP",
        "MAINT AGRMT-WAN SOFTWARE",
        "MAINT AGREE-LAN EQUIP",
        "MAINT AGREE-PC/PRINTER",
        "MAINT AGREE-MAINFRAME EQP",
        "MAINT AGRMT-VIDEO TRAN EQ",
        "SERVER SOFTWARE",
        "INTANGIBLE ASSETS",
        "IT SECURITY SOFTWARE",
        "EXTERNAL DEVELOP SOFTWARE",
        "WAN COMPUTER SOFTWARE",
        "MAINFRAME SOFTWARE",
        "OTHER INTANGIBLE ASSETS",
      ],
    },
    note: "Communications and data processing (largely the Department of Information Technology's charges), IT services, software and IT maintenance agreements",
  },
  {
    id: "nc-contracted-services",
    category: "contractors_and_it",
    when: {
      codes: [
        "PURCHASED CONTRACTUAL SERVIC",
        "ACADEMIC SERVICES",
        "ELECTRONIC MONITORING",
        "MENTAL HEALTH SERVICES",
        "SUBSTANCE USE SERVICES",
        "VETERINARY SERVICES",
      ],
    },
    note: "Purchased contractual services: professional, legal, medical and other services under contract",
  },
  {
    id: "nc-settlements-adjustments",
    category: "other",
    when: {
      codes: [
        "LEGAL, LICENSES & PERMIT COS",
        "VENDOR REFUND CLEARING",
        "P-CARD CLEARING",
        "ASSET AND OTHER ADJUSTMENTS",
        "SPECIAL ITEMS-LOSS",
        "PAYMENTS UNDER TRUST",
        "REWRD,CAPTRE,EXTRDITN EXP",
      ],
    },
    note: "Legal costs, settlements, licenses and permits; refund and purchasing-card clearing accounts and adjustments",
  },
  {
    id: "nc-operations",
    category: "agency_operations",
    when: {
      name: /^(?:OTHER SERVICES|PURCHASES FOR RESALE|UTILITY\/ENERGY SERVICES|RENTALS\/LEASES|MAINTENANCE AGREEMENTS|REPAIR SERVICES|DRUGS\/PHARMACEUTICAL SUPPLIES|VEHICLE\/EQUIPMENT OPERATING SU|RESEARCH\/DEVELOPMENT & EDU SUP|OTHER EXPENSES|FACILITY & HARDWARE SUPPLIES|TRAVEL & OTHER EMPLOYEE EXPENS|FOOD & DIETARY SUPPLIES|GENERAL ADMINISTRATIVE SUPPLIE|GENERAL ADMIN SUPPLIES|OTHER ADMINISTRATIVE EXPENSES|OTHER MATERIALS & SUPPLIES|ART, OTHER ARTIFACTS AND LITER|CLOTHING AND RECREATIONAL SUPP)$/,
    },
    note: "Running agencies: supplies, goods bought for resale (Correction Enterprises, inmate canteens), utilities, rent, repairs and maintenance, vehicles, travel and other services",
  },
];
