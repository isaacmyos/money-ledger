// City of Mesa, Arizona: the Vendor Payments dataset on the City's open data portal
// (data.mesaaz.gov, Socrata, j7s9-qiuq), published by Financial Services. Field meanings were checked
// against the values on 2026-12-12 (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per payment line: Payment Date (the date the check was printed or the payment wired),
//   Vendor Name, Amount, the accounting string that benefited (Expense Code and Name, Fund Type, Code
//   and Name, Department Code and Name, Unit), an NIGP commodity code on purchases, and the City's
//   fiscal year ("FY24-25", July to June), its Accounting Fiscal Year (2025) and Accounting Period
//   (1 = July ... 12 = June, 13 = the year-end period).
// - Every row has a fiscal year, a payment date and an amount. Accounting Fiscal Year always agrees
//   with Fiscal Year. Rows of periods 1-12 are paid in their period (period 12 runs to July 1);
//   period 13 holds year-end payments dated in mid-July after the year closes (about $4 million).
//   FY15-16 (July 2015) is the first year; FY26-27 is in progress on 2026-12-12.
// - Expense codes are the City's chart of accounts: 1xxx asset and personal-services accounts
//   (pension contributions, refunds of utility deposits and credit balances), 2xxx other services
//   (contracts, claims, benefits, housing assistance, payables passed on such as state court
//   surcharges), 3xxx commodities and utilities, 4xxx capital outlay, 5xxx debt service, 9xxx
//   pass-throughs and refunds of revenue. A code number is reused by balance-sheet and revenue
//   accounts with other names (2181 "Other Contractual Services" and "G O Bonds Payable"), so the
//   code and its name together identify an account.
// - Payroll is not in the dataset: its description says amounts recorded as Personal Services are
//   benefits related to payroll, not wages. ASRS (Arizona State Retirement System) and utility
//   payments that are not check payments are not in it either.
// - Withheld names: "REDACTED <expense name>" ("REDACTED Housing Assistance Payments", "REDACTED
//   Workers Comp Claims", "REDACTED Medical Claims Dependent"), about 1-5% of a year's dollars. The
//   description says certain vendor names were redacted for confidentiality and safety.
// - Vendor names are published with their spaces removed ("UMBBankNA", "CignaHealthandLife
//   InsuranceCompany", "LENNARARIZONACONSTRUCTIONINC", "CHESTNUT,CONSTANCE"), some with a leading
//   space. mesaCleanName restores word breaks where the letter case shows them; names in capitals
//   alone stay as one word, which the name detector cannot read, so they are never listed unless
//   reviewed (lib/privacy.ts holds unknown names back).
// - No entity type. People are listed by name (refunds, restitution, reimbursements, settlements),
//   often "LAST,FIRST".
// - Amounts are dollars and cents; under 1% of rows a year are negative (voids and corrections).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const MESA = {
  /** Code for file names (data/sources/checkbooks-mesa.json and the raw manifest). */
  code: "mesa",
  placeId: "0446000",
  state: "AZ",
  name: "Mesa",
  /** The City's fiscal year runs July to June and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  domain: "data.mesaaz.gov",
  dataset: "j7s9-qiuq",
  datasetUrl: "https://data.mesaaz.gov/Financial-Services/Vendor-Payments/j7s9-qiuq",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/0446000",
  /** FY15-16, the dataset's first fiscal year. */
  firstYear: 2016,
  /** The latest complete fiscal year: FY2027 (July 2026 to June 2027) is in progress on 2026-12-12. */
  lastYear: 2026,
  topPayees: 100,
  /** data.mesaaz.gov's robots.txt asks for one request a second. */
  crawlDelayMs: 1000,
  terms:
    "Creative Commons Attribution-NonCommercial-ShareAlike 3.0 United States (https://creativecommons.org/licenses/by-nc-sa/3.0/us/): the dataset's license is 'See Terms of Use', and the portal's terms link (https://www.mesaaz.gov/Government/ADA-Policies-Disclaimer, 'Copyright') says content on City of Mesa websites is governed by this license. The dataset describes the data as unaudited, for informational purposes only, and possibly with omissions. Attribution: City of Mesa open data portal (data.mesaaz.gov), Financial Services.",
} as const;

/** The portal's label for a fiscal year: 2025 → "FY24-25". */
export function fiscalYearText(fy: number): string {
  const two = (n: number) => String(n % 100).padStart(2, "0");
  return `FY${two(fy - 1)}-${two(fy)}`;
}

/**
 * The City's audited governmental-funds expenditures: the FY2025 ACFR's statistical section, Table 4,
 * "Changes in Fund Balance, Governmental Funds, Last Ten Fiscal Years" (modified accrual basis),
 * Total Expenditures, the latest ACFR published on 2026-12-12. In thousands of dollars.
 */
export const MESA_ACFR = {
  url: "https://www.mesaaz.gov/files/assets/public/v/1/government/accounting/fy2025-city-of-mesa-acfr-final.pdf",
  pageUrl: "https://www.mesaaz.gov/Government/Finance/Accounting",
  file: "fy2025-city-of-mesa-acfr-final.pdf",
  /** FY2022-FY2025 on PDF page 163, FY2016-FY2021 on 164 (printed pages 129-130). */
  pages: "PDF pages 163-164, printed pages 129-130",
  totalExpendituresThousands: {
    2016: 662_777,
    2017: 594_328,
    2018: 606_746,
    2019: 651_807,
    2020: 712_252,
    2021: 801_984,
    2022: 908_169,
    2023: 940_006,
    2024: 1_058_421,
    2025: 1_101_912,
  } as Readonly<Record<number, number>>,
} as const;

/** FY2015 and earlier are not in the dataset. */
export const MESA_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  {
    fiscalYear: 2015,
    reason:
      "The Vendor Payments dataset starts with FY15-16 (July 2015); no earlier fiscal year is published.",
  },
];

/** The City's prefix for a withheld payee name ("REDACTED Workers Comp Claims"). */
export const REDACTED_PREFIX = /^\s*REDACTED\b/i;
/** Every "REDACTED <expense name>" spelling is read as this one label. */
export const REDACTED_LABEL = "REDACTED";

/**
 * Restore the word breaks the portal removed from a vendor name, where the letter case shows them:
 * "CignaHealthandLifeInsuranceCompany" → "Cigna Health and Life Insurance Company", "UMBBankNA" →
 * "UMB Bank NA", "ChesterLahti" → "Chester Lahti", "McCarthyBuilding" → "McCarthy Building",
 * "Cityof Tempe" → "City of Tempe". Joining words glued to the word before are split off, but not in
 * "Highland", "Brand", "Thousand", "Husband", "Armand" or "Fernand" (-land, -rand, -sand, -band,
 * -wand, -mand, -nand) nor "Roof" or "Proof". Names in capitals alone stay as they are
 * ("LENNARARIZONACONSTRUCTIONINC", "CHESTNUT,CONSTANCE"). Commas are kept as written, so a
 * "LAST,FIRST" name still reads as a person's. Withheld names become "REDACTED". This is the
 * spelling the name detector reads and the one shown.
 */
export function mesaCleanName(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (REDACTED_PREFIX.test(trimmed)) return REDACTED_LABEL;
  return (
    trimmed
      // a lower-case letter followed by a capital starts a new word, except in Mc and Mac names
      .replace(/[a-z](?=[A-Z])/g, (m: string, offset: number, s: string) =>
        /(^|[^A-Za-z])(Mc|Mac)$/.test(s.slice(0, offset + 1)) ? m : `${m} `,
      )
      // a run of capitals followed by a capitalized word: "UMBBank" → "UMB Bank"
      .replace(/([A-Z])(?=[A-Z][a-z])/g, "$1 ")
      // joining words glued to the word before
      .replace(/([a-z]{2}[ac-kopqtuvxyz])(and)(?= [A-Z])/g, "$1 $2")
      .replace(/([a-z]{2}[a-np-z])(of|the|for)(?= [A-Z])/g, "$1 $2")
      .replace(/\b(Inc|Co|Corp|LLC)(of|and)(?= [A-Z])/g, "$1 $2")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * A payment recorded to a firm for a named person: a settlement paid to a law firm "in trust for",
 * "o/b/o" or "for the benefit of" a claimant, or a firm "and" a person as joint payees
 * ("BlackwellLawOffice,PLLCandDanielBarraza"). Read on the name as published (spaces removed).
 */
export function mesaOnBehalfOfPerson(raw: string): boolean {
  const n = raw.replace(/\s+/g, "");
  return (
    /o\/b\/o|\bFBO\b|intrustfor|onbehalfof|forthebenefitof|trustaccountfor|fortheirclient|asattorneysfor|attorneysfor[A-Z]/i.test(
      n,
    ) ||
    /(LLC|PLLC|PLC|LLP|PC|PA|Inc|Firm|Office|Offices|Group|Law)[,.]?and[A-Z][a-z]+[A-Z][a-z]+$/.test(
      n,
    )
  );
}

/** The type given to payees paid for a named person: counted with payments to individuals. */
export const ON_BEHALF_TYPE = "paid for a named person (settlement in trust, o/b/o, joint payee)";

/** The state type of a payee, from its name as published: the on-behalf form or none. */
export const mesaPayeeType = (raw: string): string | null =>
  mesaOnBehalfOfPerson(raw) ? ON_BEHALF_TYPE : null;

export const MESA_PRIVACY: PrivacyConfig = {
  redactedLabels: [REDACTED_LABEL],
  bulkLabels: [],
  isIndividualType: (t) => t === ON_BEHALF_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): companies and nonprofits whose names, as cleaned,
  // carry no legal form or institution word, many of them written in capitals with the spaces
  // removed. Left out as doubtful: law firms named for their partners, a name that is a person's
  // full name ("ARTHURJGALLAGHER&CO"), a lone surname ("CURTIS") and an unreadable abbreviation.
  knownOrganizations: new Set(
    [
      "Visit Mesa",
      "Salt River Landfill",
      "Kenco",
      "Garney Companies",
      "Hernandez Companies",
      "CGI Technologies&Solutions",
      "WISTSUPPLYEQUIPMENT",
      "MOTOROLASOLUTIONSONL",
      "MOTOROLAMANUAL",
      "Luckyman Concerts",
      "SHIINTERNATIONALCORP",
      "Trafficade",
      "OTTOENVIROMENTALSYSTEM",
      "Midway Chevrolet",
      "Midway Chevrolet Company1LLC",
      "Courtesy Chevrolet",
      "Berge Ford",
      "Arizona Beeman Drilling",
      "Versaterm",
      "VZWRLSSMYVZVBP",
      "GEAMEUS-Westfalia Separator",
      "Sunland Asphalt",
      "Ritoch-Powell&Associates",
      "Pitney Bowes Reserve Acct",
      "PPGN-RAYLLLP",
      "GRAINGER",
      "Filanc",
      "Entellus",
      "DURAMAXSOLUTIONSLLC",
      "Centurylink",
      "Blue Cross Blue Shield of Arizona",
      "Wesco",
      "PCS Mobile",
      "NATIONALMETERANDAUT",
      "Kronos",
      "J2Engineering&Environmental Design",
      "BTNLLC",
      "1107E Main AZLLC",
      "CDWGOVT#ZPV1257",
      "CDWGOVT#TJS6281",
      "CDWGOVT#PNFH583",
      "CDWGOVT#NZWQ924",
      "CDWGOVT#NVJX848",
      "CDWGOVT#NTQ3125",
      "CDWGOVT#NLPG382",
      "CDWGOVT#NJRP203",
      "CDWGOVT#MGWH480",
      "CDWGOVT#JRK4545",
    ].map(nameKey),
  ),
  // Public bodies with no institution word in their names: the Salt River Project (an agricultural
  // improvement and power district) and the Arizona Department of Transportation.
  knownGovernments: new Set(["SRP", "ADOT"].map(nameKey)),
  cleanName: mesaCleanName,
};

/** Readable names for department labels the dataset abbreviates or spells differently. */
export const MESA_AGENCY_NAMES: Readonly<Record<string, string>> = {};
