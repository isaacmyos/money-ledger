// City of Phoenix: the City Checkbook datasets on the City's open data portal (phoenixopendata.com,
// CKAN 2.9): "city-checkbook" (107 CSV files, January 2014 to December 2025) and "city-checkbook26"
// (10 files, January to October 2026). Field meanings were checked against the values of all 117
// files on 2026-12-12 (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per payment line: the check or payment date, the department, the payee (Vendor Name),
//   the commitment item (the City's budget account, its name cut to 20 characters, no number) and
//   the invoice net amount. These are payments: dated checks and ACH payments to named payees, not
//   purchase orders or ledger entries.
// - The files cover one period each, with no month in two files and none missing: half-years for
//   January 2014 to June 2017, months from July 2017 (the July-October 2017 file is one quarter).
//   Five header spellings ("Date, Department, Vendor Display, Description, Amount" to "Check/Payment
//   Date, Dept. Descrptn, Vendor Name, Commitmt Item Name, Invoice Net Amt"); the January-June 2017
//   file adds Vendor ID Number, Document Nbr and Fund Center. Dates are ISO ("2014-01-02T00:00:00")
//   or US ("1/9/2019"); amounts carry "$", commas, a minus sign or parentheses for negatives.
// - Some files end with blank rows, and six with a row holding only the file's total: five equal the
//   sum of their lines; the June 2018 file's total row is $5,352.00 more than its lines.
// - Until June 2015 the "Description" column holds commitment items mixed with project, program and
//   grant names (2,540 distinct values in FY2015, against 340-380 from FY2016), so FY2015 is not
//   mapped to categories.
// - Department names change spelling over the years ("Planning & Development", "Planning and
//   Development"); debt service is recorded under "Debt" (to FY2017) and then "Debt - CIC Lease
//   Purchase", "Debt - General Obligation Bonds" and others; some balance-sheet lines (warrants
//   payable, use taxes) have no department.
// - Payroll is not in the files: no commitment item for wages or salaries; payments to insurers,
//   benefit plans and the like appear. Pension contributions to the retirement systems do not
//   appear (an item "Pens Contrib-Police" nets to $0).
// - No entity type. Withheld names: "Court Restitution: Name withheld" (restitution paid to crime
//   victims through the Municipal Court). People are listed by name ("LAST, FIRST"): instructors,
//   interpreters, refunds, settlements. Imprest accounts and petty cash funds are listed as payees.
// - Some lines are negative (credits and corrections); they are netted (run.ts counts them).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const PHX = {
  /** Code for file names (data/sources/checkbooks-phoenix.json and the raw manifest). */
  code: "phoenix",
  placeId: "0455000",
  state: "AZ",
  name: "Phoenix",
  /** The City's fiscal year runs July to June and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  domain: "www.phoenixopendata.com",
  datasetUrl: "https://www.phoenixopendata.com/dataset/city-checkbook",
  datasetUrl26: "https://www.phoenixopendata.com/dataset/city-checkbook26",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/0455000",
  firstYear: 2015,
  /** The latest complete fiscal year: FY2027 (July 2026 to June 2027) is in progress on 2026-12-12. */
  lastYear: 2026,
  topPayees: 100,
  /** robots.txt of www.phoenixopendata.com: "Crawl-delay: 10" for every agent. */
  crawlDelayMs: 10_000,
  terms:
    "Public record published by the City of Phoenix on its open data portal (phoenixopendata.com). The dataset pages and the portal's Terms of Use page (https://www.phoenixopendata.com/pages/terms-of-use) answer automated requests and the user's browser with a browser check, so no license could be read on December 12, 2026; none is recorded in the files.",
} as const;

/**
 * The City's audited governmental-funds expenditures: the FY2025 ACFR's statistical section,
 * Table 4, "Changes in Fund Balances of Governmental Funds, Last Ten Fiscal Years" (modified accrual
 * basis), Total Expenditures, the latest ACFR published on 2026-12-12. In thousands of dollars.
 */
export const PHX_ACFR = {
  url: "https://www.phoenix.gov/content/dam/phoenix/financesite/documents/acfr/2025PHXACFRFinalOnlineRS.pdf",
  pageUrl:
    "https://www.phoenix.gov/administration/departments/finance/financial-reporting/annual-comprehensive-financial-report.html",
  file: "2025PHXACFRFinalOnlineRS.pdf",
  /** FY2022-FY2025 on PDF page 278, FY2016-FY2021 on 279. */
  pages: "PDF pages 278-279, printed pages 252-253",
  totalExpendituresThousands: {
    2016: 2_419_376,
    2017: 2_237_620,
    2018: 2_531_412,
    2019: 2_530_281,
    2020: 2_930_951,
    2021: 3_316_023,
    2022: 3_581_226,
    2023: 3_555_414,
    2024: 3_772_108,
    2025: 4_022_426,
  } as Readonly<Record<number, number>>,
} as const;

/** FY2014 is only half published. */
export const PHX_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  {
    fiscalYear: 2014,
    reason:
      "The City Checkbook starts in January 2014, halfway through FY2014 (July 2013 to June 2014); no earlier payments are published.",
  },
];

/** Readable names for the departments' older or variant spellings, so a department keeps one name. */
export const PHX_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Budget & Research": "Budget and Research",
  "Community & Economic Development": "Community and Economic Development",
  "Planning & Development": "Planning and Development",
  "Public Defenders Office": "Public Defender",
  "Office of Government Relations": "Government Relations",
  "Office of Environmental Programs": "Environmental Programs",
  Retirement: "Retirement Systems",
  "Phoenix Employment Relations Board": "Phoenix Employment Relations Board (PERB)",
  "Phoenix Employment Relations Board(PERB)": "Phoenix Employment Relations Board (PERB)",
};

/**
 * The CSV resources of the two datasets, in the order the portal's sitemap
 * (https://www.phoenixopendata.com/sitemap-0.xml, read 2026-12-12) lists them. The portal's CKAN
 * API (/api/) and datastore (/datastore/) are disallowed by its robots.txt, and its dataset pages
 * answer automated requests with a Turnstile check, so the resources are found through the sitemap
 * and read from their download links (/dataset/<name>/resource/<id>/download), which robots.txt
 * allows and which redirect to the portal's file store.
 */
export const PHX_RESOURCES: Readonly<
  Record<"city-checkbook" | "city-checkbook26", readonly string[]>
> = {
  "city-checkbook": [
    "86752a7d-4af2-40ca-8270-522ab9fdff26",
    "f1c80d4a-3d97-4fcf-8dae-3d53d9c15b41",
    "60912f2d-1a4a-4095-bb40-6e5e4b7b9006",
    "9ac4229c-54e1-4032-a627-3a09a8cc5f9e",
    "3cc188df-2c9b-4f4b-bfc4-f5ac105bdf2f",
    "6864065e-86cd-453d-a9bd-91fabfb07137",
    "262e77e9-eb1a-46bc-83c3-affcbdff15d3",
    "61e17beb-2550-4f2d-b7b3-d58276d20e33",
    "cc4dfb5b-186e-413c-8553-cf14432bbf3d",
    "decc2a4a-b814-47be-86fe-0379c6416d4e",
    "c415b943-f9c6-499d-a051-be860b0c6012",
    "60e4f75d-3363-44fe-991d-f2c80451029d",
    "6d48966c-bc58-4341-9212-6a8a2c77324c",
    "39152e39-8a96-4f5e-b005-561607d64762",
    "1d9f34c8-f56e-461a-8a12-094683446fa9",
    "ec4e3ea8-54a2-4503-b0c1-20d867db992b",
    "74f38130-a5e6-44fc-815f-2ce0fe867c0c",
    "f50c616d-d96d-4da5-b568-72b81137bdb4",
    "e563d14a-188a-400f-907d-cd58c7929ae4",
    "8ca3a0ae-a46c-40e6-b955-e54f375288a2",
    "8547dd33-8f66-435c-be3f-d9e422ad3731",
    "dfa4fa0c-5fae-4f44-9b10-1e4946233657",
    "780124f3-e7c4-4047-9c88-29016abb21fe",
    "53648f2c-922a-4ac4-97e4-306adc0e71d1",
    "5d6cbb8f-ac96-439d-8416-02cb7a4bf405",
    "b4e2068c-7a70-4ecf-83a7-e5b89cff1640",
    "8206d956-8ae1-4302-8044-d5ab05cabe33",
    "a7c80532-b3b4-4a5d-abe8-82b5abbbe769",
    "140936f2-3cca-49c6-bcda-2489ef0f3f10",
    "12f179ea-d348-4746-99e7-f5b79d9436cc",
    "a72397c7-392d-4d92-9645-3bccfcc7104e",
    "a79f83e4-be93-41d8-bf44-ee1987f2cb52",
    "bccd28e3-2598-4cb2-b36d-e5410d406937",
    "69501b52-c9ad-4674-bcaa-b09675ddbbeb",
    "da3a4bac-0340-447c-acc8-ff54092d01e5",
    "e10ac082-0bc9-4a31-b1bb-4106a86756af",
    "83d47a2d-a272-4974-9ea8-49ff1f1a69fc",
    "c09445dc-452e-4141-b9ac-06d18a93287a",
    "9c0679b4-125a-401d-b1ce-6e2321dc54ae",
    "f72f5ac0-0a99-4964-8f1d-7beebcef0d93",
    "b2bf8ca5-2910-4bf5-94d5-1d7d45b8d5ab",
    "aff3b1df-a54a-4f8b-9680-c3dada3998a4",
    "cba16a1f-edb0-4545-9deb-3ea6cb38a417",
    "22bd672d-5976-49e7-ba0a-0fa5cb091fb6",
    "81b038a5-229d-4b61-93e5-593606dd2a9f",
    "d195357c-51dd-4fd0-a9cc-d5a14b99c2b7",
    "2417a98e-cb97-4638-b030-880036ac345a",
    "6683cc8f-183a-44e7-a0e2-3ca1d2c8a5aa",
    "cdfbaea4-fc4d-42f1-bf4b-6a4155c0f1bb",
    "6a49c1ea-9d9c-4313-ae94-29c90b8c5368",
    "3b26a776-49ab-4dcb-9ba4-bc1f25c33d0d",
    "e3030e2b-7a12-4cff-b8ee-c71e51d0a904",
    "49aed730-32d7-473f-9eb7-3aa5459f951e",
    "ae149b6f-4d7e-499d-89d5-44c30e726d37",
    "7c1d255d-26a8-4342-8fb5-26fc32c1cdae",
    "692751a8-9d72-4511-ab1f-c89d1a55b10f",
    "7e50abbe-50db-4273-a28a-8ce0e33087f3",
    "0911477d-836a-4b61-b6f6-9cfdbe82739c",
    "3444095d-0055-4111-843e-7e02b9a745d6",
    "d243a2da-effd-43ae-b601-866c1a6fa751",
    "c10b7022-e6d9-4bf2-a7cd-2f1c623e8a0b",
    "f73ebdd3-e0ee-48a7-8d53-5b2859509028",
    "1d24bd35-f815-40b5-893e-8294d1f5f94e",
    "5eaae9a4-517b-491a-a853-37d6e87c57a5",
    "292aea39-c272-4606-8960-defeb4b0f84d",
    "b597ab80-30f7-4e60-ad32-ef126b113abc",
    "c38e5bfd-a069-4f0a-ada4-1477205c89ef",
    "502bfc2a-7012-4984-87eb-233ee23bdd47",
    "0d67493d-a9df-4180-a5d5-0a0805df39d5",
    "d5175021-7d73-4df4-8b76-6e448981b98a",
    "7df9abfc-4e64-4f36-b248-f4bf3f31805a",
    "bc34504a-10d6-45a2-9bce-468e6873aa18",
    "94503615-69ba-43e2-a3d7-fd2e98478813",
    "9655b5c0-fd75-41f2-9efd-1b58a3da6d53",
    "3015f43c-b974-4135-bfe3-a35b4c435180",
    "65aee985-c99c-4e7b-b613-a08299f9d895",
    "20d6837e-502d-470b-85b4-d1994ab0afc2",
    "d733a8b3-8b62-4ffe-a5a2-26ca0a825484",
    "80c7c992-91e6-42e3-87af-2d45935d0fa3",
    "dcd5049c-959e-4ff2-babe-da066c314867",
    "08f46d1c-ce32-4afe-9344-ca907b120079",
    "5ea6c76f-257b-4757-8395-0da746208f1e",
    "580b2d67-6415-4468-bf06-11b745baf6f5",
    "b74736a7-a90b-447d-8d17-54283b7663ce",
    "54e17fe0-7100-47ab-8b39-b6fcc0e7d9ed",
    "f66ba49b-f238-4f53-a7ae-64c75648e372",
    "cd32d2f0-b865-4fd7-a809-b18d1ca55874",
    "280fce4c-f305-423c-bc6a-92508974b96b",
    "c75ab7a3-9c52-4a7c-8ae5-ca5a80e9d23a",
    "4c8b6200-18f0-412e-bb74-46745d162733",
    "b90765e1-b803-4b6d-a6ff-33fe4803f80a",
    "0249deba-3d57-4881-a84e-dbe1c36df07f",
    "4a1ddd19-92b9-4134-bd20-3ff1aad157d9",
    "caa8aabf-ea31-4058-85b1-83fb8e496961",
    "13f086d7-8a50-42d6-8ff3-90bdbfd84c2f",
    "62772491-0506-4003-8a22-75109b930447",
    "2509fec1-e9fc-4be6-8878-9d793fa67fe5",
    "37a3d96e-7631-47fb-b150-d9b0da3ed671",
    "68fb83ed-f37e-4e28-89e7-3d5cc6f575e7",
    "fbd7d365-5847-4bd3-880a-2e8d608217f1",
    "a5f9b71f-4ca3-41bc-8160-01a91a71cc0f",
    "7b1cc6a2-3691-4ca4-bef4-5bbf6a9152af",
    "8a1132fe-2bf7-4c18-b941-be541f0844ee",
    "58392a64-3425-481a-a42e-e965c714083a",
    "e76eccc1-c4e0-4823-ba33-a23d2a6d1397",
    "2cd0bb67-4c53-4dbb-acf8-3c230d8d6cac",
    "290b8b4b-8053-4429-ae88-09d315915ac6",
  ],
  "city-checkbook26": [
    "a1fdbfa5-b811-432f-a9dd-81294e0a4550",
    "077a647a-a157-4fb8-8137-c022b222e802",
    "62b96cb0-e292-48f4-89e7-8a03151f980e",
    "4d1f7297-2c49-4c2f-bf07-584a47e993ef",
    "fcfe8aed-2d56-43ab-bcb9-795841eb88f0",
    "47792375-013f-4748-b69c-8c59e83766a8",
    "66c5c09f-fc43-49be-b0fc-445cd2afab7e",
    "8a1d69fe-cd7c-4045-a258-54e4573ac1e8",
    "82e96a80-cb28-4824-8dec-59c8ff22928d",
    "41381a18-897b-4a9c-8161-3983bc45f8ba",
  ],
};

export type PhxDataset = keyof typeof PHX_RESOURCES;

/** The portal's download link for a resource (it redirects to the file store). */
export const resourceUrl = (dataset: PhxDataset, id: string): string =>
  `https://${PHX.domain}/dataset/${dataset}/resource/${id}/download`;

/** The City's label for a payee whose name it withheld (court restitution paid to victims). */
export const WITHHELD_LABEL = "Court Restitution: Name withheld";

/** Spacing differs between spellings of the same payee ("MCCARTHY  KIEWIT JV"). */
export function phxCleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export const PHX_PRIVACY: PrivacyConfig = {
  redactedLabels: [WITHHELD_LABEL],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): companies and nonprofits among the top payees whose
  // names carry no legal form or institution word (the convention and visitors bureau, a health
  // plan, a community development nonprofit whose name is cut short). Left out as doubtful: firms
  // named for their founders ("BROWN & CALDWELL", "GANNETT FLEMING", "HELLMUTH OBATA & KASSABAUM",
  // "ARRINGTON WATKINS"), a one-word name ("LION") and "NINETY-FIRST AVENUE".
  knownOrganizations: new Set(
    [
      "GREATER PHOENIX CONVENTION &",
      "GRAINGER",
      "KONE ELEVATORS",
      "COURTESY CHEVROLET",
      "COURTESY CHEVROLET GMAC",
      "SUNLAND ASPHALT",
      "ENTELLUS",
      "WESCO",
      "TRANSOURCE COMPUTERS",
      "CENTURYLINK",
      "AIRBUS HELICOPTERS",
      "MERCY CARE",
      "LOCAL INITIATIVES SUPPORT CORPORATI",
    ].map(nameKey),
  ),
  // Arizona's Medicaid agency (Arizona Health Care Cost Containment System).
  knownGovernments: new Set(["AHCCCS"].map(nameKey)),
  cleanName: phxCleanName,
};

/**
 * Commitment item names (FY2016-FY2026) that the name detector reads as a person's, reviewed
 * 2026-12-12: all are account names ("ADA" and "Ann" are abbreviations, "Long" and "Manual" words).
 * run.ts stops on any other item name the detector reads as a person's.
 */
export const PHX_ITEM_NAMES_REVIEWED: ReadonlySet<string> = new Set([
  "CM@R Pre-Construct",
  "ADA Emp Accommodatn",
  "Long Distance Chrgs",
  "Manual Clearing",
  "Emp Reim-Tran Tickts",
  "ADA Non-Emp Accomdat",
  "Ann Svc Design Contr",
  "Fixd Asst-C Hardware",
  "FA-Major Str-NonDepr",
  "Long-Term Disab Ins",
  "Loan Repay Receipts",
  "Tipping Fee SR 85",
]);
