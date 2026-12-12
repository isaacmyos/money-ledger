// Anomalies checked one by one (docs/data-anomalies.md, "Checked cases"). Each finding names the
// cases it covers; anomalies-run.ts files every matching scan result under it, ahead of the rules
// in anomaly-causes.ts.
import type { Scope } from "../../schema/types.ts";
import type { Anomaly, Cause } from "./anomalies.ts";

export interface FindingMatch {
  placeId: string;
  scope?: Scope;
  /** Fiscal years (the record's `fiscalYear`). */
  years?: readonly number[];
  /** Anomaly fields, e.g. "revenue.total", "debtOutstanding", "revenue/spending". */
  fields?: readonly string[];
}

export interface Finding {
  id: string;
  cause: Cause;
  reason: string;
  match: readonly FindingMatch[];
}

export const matches = (
  m: FindingMatch,
  a: Pick<Anomaly, "placeId" | "scope" | "fiscalYear" | "field">,
): boolean =>
  m.placeId === a.placeId &&
  (m.scope === undefined || m.scope === a.scope) &&
  (m.years === undefined || m.years.includes(a.fiscalYear)) &&
  (m.fields === undefined || m.fields.includes(a.field));

export const findingFor = (a: Anomaly): Finding | undefined =>
  FINDINGS.find((f) => f.match.some((m) => matches(m, a)));

export type { Cause };

const INCOME = "revenue.bySource.individual_income_tax";
const CORPORATE = "revenue.bySource.corporate_income_tax";
const BOTH = ["state_government", "state_and_local"] as const;
const both = (placeId: string, years: number[], fields: string[]): FindingMatch[] =>
  BOTH.map((scope) => ({ placeId, scope, years, fields }));

// Order matters: a case goes to the first finding that matches it.
export const FINDINGS: readonly Finding[] = [
  // The 30 largest swings (all states), docs/data-anomalies.md.
  {
    id: "finding:pass-through-entity-taxes",
    cause: "real_event",
    reason:
      "New York's and California's corporate income tax (T41) jumps in fiscal 2022 (New York $4.95B to $23.69B, and it stays there; California $26.10B to $46.01B). Both states began elective pass-through entity taxes for tax year 2021, paid by partnerships and S corporations as a workaround for the federal $10,000 cap on deducting state taxes, and Census appears to count them as corporate income tax. Individual income tax (T40) and federal aid also rose in New York's fiscal 2022 total.",
    match: [
      ...both("36", [2022], [CORPORATE, "revenue.total"]),
      ...both("06", [2022], [CORPORATE]),
    ],
  },
  {
    id: "finding:california-income-tax-timing",
    cause: "real_event",
    reason:
      "California's income taxes (T40, T41) moved with filing deadlines and capital gains. Fiscal 2020 (to June 2020) lost payments when the 2020 deadline moved from April 15 to July 15, and fiscal 2021 received them on top of a capital-gains surge (individual income tax $84.4B to $146.3B). In 2023 the state postponed its filing and payment deadline to November 16, 2023 for most counties after winter storms, so payments normally made by June 2023 arrived in fiscal 2024 (individual $146.2B, $96.4B, $123.1B in fiscal 2022-2024).",
    match: both("06", [2021, 2023, 2024], [INCOME, CORPORATE, "revenue.total"]),
  },
  {
    id: "finding:california-medicaid-expansion",
    cause: "real_event",
    reason:
      "Medi-Cal's expansion under the Affordable Care Act (January 2014) had its first full year in fiscal 2015, paid almost entirely by the federal government at first: vendor payments (E74) rose $27.4B and federal public welfare aid (B79) $20.3B.",
    match: both(
      "06",
      [2015],
      ["spending.byFunction.public_welfare", "revenue.bySource.federal_aid"],
    ),
  },
  {
    id: "finding:california-2022-spending",
    cause: "real_event",
    reason:
      "California's fiscal 2022 (July 2021 to June 2022) spent a record surplus and federal relief: Medi-Cal and other public welfare +$21.6B (Census moved Medicaid vendor payments from E74 to E79 that year, inside the same field), financial administration (E23) +$11.6B, consistent with the Golden State Stimulus payments to residents, aid to local governments in 'other' (M89, M30) +$10.9B, higher education +$13.3B and K-12 +$10.5B. Census's 2022 code change also moved $2.7B of Medicare drug payments to the federal government (S67, public welfare) into S89 ('other').",
    match: both(
      "06",
      [2022],
      [
        "spending.total",
        "spending.byFunction.other",
        "spending.byFunction.government_administration",
        "spending.byFunction.higher_education",
      ],
    ),
  },
  {
    id: "finding:federal-relief-texas-new-york",
    cause: "real_event",
    reason:
      "Federal COVID-19 relief: the CARES Act Coronavirus Relief Fund (spring 2020) and the American Rescue Plan's state fiscal recovery funds (2021), plus higher Medicaid matching. In Census's items it is mostly federal aid for health and hospitals (B42, fiscal 2019-2021: Texas state government $2.1B, $12.5B, $33.3B; Texas state and local $2.5B, $13.0B, $35.3B) and 'other' federal aid (B89, B94).",
    match: [
      ...both("48", [2020, 2021], ["revenue.bySource.federal_aid"]),
      ...both("36", [2021], ["revenue.bySource.federal_aid"]),
    ],
  },
  {
    id: "finding:interest-earnings-california",
    cause: "real_event",
    reason:
      "Interest earnings (U20) rose with interest rates: California's state-and-local U20 went from $2.5B (fiscal 2022) to $10.7B and $20.7B in fiscal 2023 and 2024. Other miscellaneous revenue (U99) also rose.",
    match: both("06", [2023, 2024], ["revenue.bySource.other_revenue"]),
  },
  {
    id: "finding:texas-debt",
    cause: "census_coding",
    reason:
      "Census's year-end long-term debt (49U) for the Texas state government doesn't follow from the borrowing and repayment Census itself records: $38.4B (2021), $59.5B, $48.0B, $64.9B (2024), while long-term debt issued minus retired (29U - 39U) was +$2.0B, +$3.2B and +$4.3B in 2022-2024. The 2023 figure looks low or the 2022 and 2024 figures high; not resolved with Census.",
    match: [
      { placeId: "48", scope: "state_government", years: [2024], fields: ["debtOutstanding"] },
    ],
  },

  // Minneapolis, fiscal 2017-2023 (design review data concern 1, and docs/requests.md).
  {
    id: "finding:minneapolis-sales-tax-is-tax-increment",
    cause: "census_coding",
    reason:
      "Census's general sales tax (T09) for Minneapolis in fiscal 2017-2020 equals the City's audited property tax increment to the thousand (55,666; 62,129; 66,303; 69,418), and tax increment is also in Census's property tax (T01; 2019: T01 353,456 vs audited property tax 287,049 + tax increment 66,303). The City's actual local sales, entertainment and lodging taxes (audited 'local taxes' 83,266; 89,794; 89,182; 49,290) are left out. From fiscal 2021, T09 is the real sales tax again, so the 2021 drop is the coding ending, not a fall in sales tax. Source: the City's ACFRs (FAC 2020-12-CENSUS-0000186308 and 2024-12-GSAFAC-0000370997, Schedule 2).",
    match: [
      {
        placeId: "2743000",
        years: [2017, 2018, 2019, 2020, 2021],
        fields: ["revenue.bySource.sales_tax"],
      },
    ],
  },
  {
    id: "finding:minneapolis-conduit-debt",
    cause: "census_reclassification",
    reason:
      "Through survey 2021 (fiscal 2020) Census counted debt Minneapolis issued for private borrowers (conduit bonds, 44T: $1.74B at the end of 2020) and, it appears, the interest on it: Census's interest paid (I89) was $112-138M a year in fiscal 2018-2020 against the City's audited interest on its own debt of $18-21M, and Census's interest earnings (U20) $92-105M against audited $15-31M. Census stopped collecting conduit debt in survey 2022, and in fiscal 2021 I89 falls to $19.0M (audited $17.5M) and U20 to $8.3M (audited $0.8M).",
    match: [
      {
        placeId: "2743000",
        years: [2021],
        fields: [
          "debtOutstanding",
          "spending.byFunction.interest_on_debt",
          "revenue.bySource.other_revenue",
        ],
      },
      { placeId: "2743000", years: [2020], fields: ["spending.byFunction.interest_on_debt"] },
    ],
  },
  {
    id: "finding:minneapolis-2020-2021-revenue",
    cause: "census_coding",
    reason:
      "Minneapolis's Census revenue falls 28% from fiscal 2020 to 2021 ($1.37B to $0.99B), while the City's audited governmental revenue barely moved. The fall is Census coding on both sides: fiscal 2020 property tax (T01 $427.8M) is $50.2M above the audited property tax plus tax increment ($377.6M), and 2020 sales tax is tax increment (above); fiscal 2021 drops conduit-bond interest earnings (-$88.7M, above) and leaves out the City's community development charges (A50, $97.6M in 2020; audited charges for community planning and economic development $62.5M in 2021, back in 2022 under A89), which is also why charges rise again in 2022.",
    match: [
      {
        placeId: "2743000",
        years: [2021],
        fields: ["revenue.total", "revenue.bySource.charges_fees"],
      },
      { placeId: "2743000", years: [2022], fields: ["revenue.bySource.charges_fees"] },
    ],
  },
  {
    id: "finding:minneapolis-housing-2021-2023",
    cause: "census_coding",
    reason:
      "From fiscal 2021 Census has no current housing and community development spending (E50) for Minneapolis, only construction (F50: $54.4M, $48.8M, none in 2023), after $144-200M a year of E50 in 2015-2020. The City's audited community planning and economic development expenses were $194.2M, $228.5M and $198.4M in 2021-2023, in line with earlier years, so Census leaves most of this spending out (2023 is shown as not reported).",
    match: [
      {
        placeId: "2743000",
        years: [2021],
        fields: ["spending.byFunction.housing_community_development"],
      },
    ],
  },
  {
    id: "finding:minneapolis-2023",
    cause: "real_event",
    reason:
      "Fiscal 2023: police (E62) +$84.0M, partly real (the City's audited public safety expenses rose from $305.8M to $362.0M) and partly Census no longer listing protective inspection (E66, $24.3M in 2022, in 'other') separately. Other revenue falls $72.2M because Census's 2023 interest earnings (U20 $1.1M) match only the City's business-type activities ($1.1M audited); its governmental activities earned $47.9M, and special assessments (U11, $37.6M in 2022) are missing.",
    match: [
      {
        placeId: "2743000",
        years: [2023],
        fields: [
          "spending.byFunction.police",
          "spending.byFunction.other",
          "revenue.bySource.other_revenue",
        ],
      },
    ],
  },

  // Salt Lake City (design review data concern 2).
  {
    id: "finding:salt-lake-city-2024-imputed",
    cause: "census_imputation",
    reason:
      "Salt Lake City did not report for survey 2024: Census estimated all 50 items (flag I). The estimate repeats or scales fiscal 2023's current items and leaves out every capital outlay (F) item and the utility items, so spending falls 50% and revenue is 1.84 times spending. The City's audited fiscal 2024 report (FAC 2024-06-GSAFAC-0000357232) shows $522.6M paid for airport construction, $231.4M for the sewer utility and $73.4M of governmental capital outlay, and $655.0M of new airport debt, none of which is in Census's figures.",
    match: [{ placeId: "4967000", years: [2024] }],
  },
  {
    id: "finding:salt-lake-city-airport",
    cause: "real_event",
    reason:
      "The rebuilding of Salt Lake City International Airport (terminal redevelopment substantially opened in 2020, final phases through 2024, per the City's audited report): airport construction (F01) $154M (2016), $298M, $546M (2018) and $395-464M in 2022-2023, financed with airport revenue bonds (debt $0.58B in 2016 to $1.68B in 2017 and $4.11B in 2022). Spending exceeds revenue in 2018-2021 for the same reason.",
    match: [
      {
        placeId: "4967000",
        years: [2017, 2018],
        fields: ["spending.total", "spending.byFunction.other", "debtOutstanding"],
      },
      { placeId: "4967000", years: [2018, 2019, 2020, 2021], fields: ["revenue/spending"] },
    ],
  },

  // Huntsville (design review data concern 3).
  {
    id: "finding:huntsville-2022-2023-spending",
    cause: "census_coding",
    reason:
      "Census's general expenditure for Huntsville in fiscal 2022 and 2023 is far below the City's audited spending, so revenue is 1.64 and 1.57 times spending. Census counts $90.9M and $87.1M of general capital outlay where the audited governmental funds show $157.3M and $196.1M, and none of the City's payments to Huntsville City Schools (audited intergovernmental assistance $33.9M and $36.6M; Census recorded such payments as M12 before 2022). Census's fiscal 2023 taxes also repeat fiscal 2022's (sales tax T09 303,110 both years; audited $303.1M and $325.5M). Source: FAC 2024-09-GSAFAC-0000373984, Schedule D and tax revenues by source.",
    match: [{ placeId: "0137000", years: [2022, 2023], fields: ["revenue/spending"] }],
  },

  // Other cities named in the design review, and the largest city swings.
  {
    id: "finding:anchorage-utility-sale",
    cause: "census_coding",
    reason:
      "Census records $694.6M of special assessments (U11) for Anchorage in fiscal 2020, against $1-4M in other years. The Municipality sold its electric utility (Municipal Light & Power) to Chugach Electric Association on October 30, 2020 (audited 2020 report, FAC 2020-12-CENSUS-0000129836, Note 23), and electric utility revenue (A92) disappears from Census's record the next year. The audited report treats the sale as a special item of the utility, not as special assessments; Census appears to have counted sale proceeds as general revenue. Fiscal 2021 revenue falls back for the same reason.",
    match: [
      {
        placeId: "0203000",
        years: [2020, 2021],
        fields: ["revenue.total", "revenue.bySource.other_revenue"],
      },
      { placeId: "0203000", years: [2020], fields: ["revenue/spending"] },
    ],
  },
  {
    id: "finding:chicago-2021-census-coverage",
    cause: "census_reclassification",
    reason:
      "From fiscal 2021 Census's record for Chicago takes in more of the City's funds. Census's 2021 property tax (T01 $3,348.0M, up from $1,450.2M) equals the audited property tax ($1,568.8M) plus special area (tax increment financing) property tax ($1,027.1M) plus the real estate transaction tax ($752.1M) exactly (FAC 2021-12-CENSUS-0000138815). Financial administration (E23) jumps from $162.9M to $2,227.1M, while the City's audited general government expenses rose only from $2,258.9M to $2,592.8M.",
    match: [
      {
        placeId: "1714000",
        years: [2021],
        fields: [
          "revenue.total",
          "spending.total",
          "revenue.bySource.property_tax",
          "spending.byFunction.government_administration",
        ],
      },
    ],
  },
  {
    id: "finding:memphis-schools",
    cause: "unit_change",
    reason:
      "Memphis City Schools was part of the City of Memphis in Census's files until it merged into Shelby County Schools in July 2013: about $1.1B a year of K-12 spending (E12) and the state and county school aid that paid for it (C21, D21) leave the city's record in fiscal 2014. The 2012 and 2013 records already say so.",
    match: [{ placeId: "4748000", years: [2014] }],
  },
];
