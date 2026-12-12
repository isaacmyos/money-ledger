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
    cause: "census_reclassification",
    reason:
      "Corporate income tax (T41) jumps in one year, by 45% or more and by more than individual income tax (T40) moves, and stays up, in 21 states that offer elective pass-through entity taxes (paid by partnerships and S corporations for their owners, a response to the federal cap on deducting state taxes): New York $4.95B to $23.69B and California $26.10B to $46.01B in fiscal 2022, Minnesota $2.42B to $5.27B, Massachusetts $3.67B to $6.86B, Illinois $5.73B to $11.03B, New Jersey $3.57B to $5.96B (2021), Kentucky $1.21B to $2.04B and Nebraska $0.69B to $1.72B (2024), and others (docs/data-anomalies.md). Census's survey has one item for corporate (T41, 'Corporation Net Income Tax') and one for individual income tax (T40), and its documentation doesn't mention these taxes. Minnesota Management and Budget's fiscal 2025 figures show corporate franchise tax of $3.19B and individual income tax of $16.66B, against Census's fiscal 2024 $5.88B and $13.27B; the sums are close. So Census appears to count the entity taxes as corporate income tax; Census hasn't said so.",
    match: [
      ...both("01", [2022], [CORPORATE, INCOME]),
      ...both("04", [2023], [CORPORATE, INCOME]),
      ...both("06", [2022], [CORPORATE, INCOME]),
      ...both("08", [2023], [CORPORATE, INCOME]),
      ...both("13", [2023], [CORPORATE, INCOME]),
      ...both("16", [2022], [CORPORATE, INCOME]),
      ...both("17", [2022], [CORPORATE, INCOME]),
      ...both("19", [2024], [CORPORATE, INCOME]),
      ...both("20", [2023], [CORPORATE, INCOME]),
      ...both("21", [2024], [CORPORATE, INCOME]),
      ...both("24", [2022], [CORPORATE, INCOME]),
      ...both("25", [2022], [CORPORATE, INCOME]),
      ...both("26", [2022], [CORPORATE, INCOME]),
      ...both("27", [2022], [CORPORATE, INCOME]),
      ...both("29", [2024], [CORPORATE, INCOME]),
      ...both("31", [2024], [CORPORATE, INCOME]),
      ...both("34", [2021], [CORPORATE, INCOME]),
      ...both("36", [2022], [CORPORATE, INCOME, "revenue.total"]),
      ...both("44", [2023], [CORPORATE, INCOME]),
      ...both("49", [2023], [CORPORATE, INCOME]),
      ...both("51", [2023], [CORPORATE, INCOME]),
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
  // QA round, December 2026 (docs/qa/; docs/data-anomalies.md, "QA round").
  {
    id: "finding:alabama-2024-short-term-debt",
    cause: "census_coding",
    reason:
      "Alabama's local short-term debt (64V) in Census's 2024 estimate is $13.06B, against $0.41-0.60B in 2022-2023. In the 2024 Individual Unit File the Townley Water Authority (Census ID 014127218273), a sampled special district, reports 64V of 364,000 (thousand dollars) while its 19U, 49U and 61V are 364: a thousand times too large, most likely a keying error, which Census's sample weighting multiplies into most of the jump. Not confirmed with Census.",
    match: [
      { placeId: "01", scope: "state_and_local", years: [2024], fields: ["debtOutstanding"] },
    ],
  },
  {
    id: "finding:idaho-2024-kootenai-hospital",
    cause: "unit_change",
    reason:
      "Idaho's local hospital spending (E36) falls from $1.19B to $0.33B in fiscal 2024 because the Kootenai Hospital District (Census ID 164055189897; E36 $754.5M in 2022 and $828.5M in 2023) is in the 2022 and 2023 unit files and directories and not in 2024's.",
    match: [
      {
        placeId: "16",
        scope: "state_and_local",
        years: [2024],
        fields: ["spending.byFunction.hospitals"],
      },
    ],
  },
  {
    id: "finding:west-virginia-debt",
    cause: "census_coding",
    reason:
      "West Virginia state government: in survey 2022 long-term debt (49U) goes from $5.89B to $20.01B. Census kept the former conduit bonds (44T, $7.48B) in 49U, and records $7.03B of new long-term debt issued (29U) against $1.0-1.4B in other years. In 2024 it records $6.67B retired (39U) against $0.3-0.6B a year in 2021-2023, and 49U falls to $15.07B. Neither large item is confirmed with Census.",
    match: [
      { placeId: "54", years: [2022], fields: ["debtOutstanding"] },
      { placeId: "54", scope: "state_government", years: [2024], fields: ["debtOutstanding"] },
    ],
  },
  {
    id: "finding:washington-capital-gains-tax",
    cause: "real_event",
    reason:
      "Washington's individual income tax (T40) appears in fiscal 2023: its tax on long-term capital gains, first collected that year. Washington taxes no wages or salaries.",
    match: both("53", [2023], [INCOME]),
  },
  {
    id: "finding:wilmington-wage-tax",
    cause: "census_reclassification",
    reason:
      "Census counts Wilmington's wage tax (earned income tax) as individual income tax (T40, $57.6M) through survey 2016 and as other taxes (T99, $60.3M) from survey 2017.",
    match: [
      {
        placeId: "1077580",
        years: [2017],
        fields: [INCOME, "revenue.bySource.other_taxes"],
      },
    ],
  },
  {
    id: "finding:louisville-debt-coverage",
    cause: "census_reclassification",
    reason:
      "Census's debt for Louisville Metro: closing 49U $3.75B in survey 2021, opening 19U $1.32B and closing $0.54B in 2022, $0.47B in 2023, opening $4.31B and closing $4.41B in 2024, while interest paid (I89) stays at $126-141M a year and sewer construction (F80, the Metropolitan Sewer District's) is in the record every year. About $3-4B of long-term debt, most likely the sewer district's, is out of Census's count in 2022-2023 and back in 2024; the conduit bonds (44T $0.90B) account for little of it.",
    match: [{ placeId: "2148003", years: [2022, 2024], fields: ["debtOutstanding"] }],
  },
  {
    id: "finding:bridgeport-2024-police",
    cause: "census_coding",
    reason:
      "Bridgeport's police spending (E62) falls from $101.4M to $28.8M in survey 2024 while spending Census can't assign to a function rises $44.8M (E89 +$28.4M, F89 +$16.4M); fire (E24) also falls $8.6M. A cut of this size is unlikely; probably a change in how the spending was reported. The City's audited report hasn't been checked.",
    match: [
      {
        placeId: "0908000",
        years: [2024],
        fields: ["spending.byFunction.police", "spending.byFunction.other"],
      },
    ],
  },
  {
    id: "finding:louisville-police-and-highways",
    cause: "census_coding",
    reason:
      "Louisville Metro's police spending (E62) falls from $207.6M (survey 2022) to $153.4M (2023) and $105.7M (2024) while total spending is flat ($2.22B, $2.25B, $2.21B); in 2023 current highway spending (E44) rises $67.3M, about the police drop. Probably a change in how spending was reported, not cuts; Metro's audited report hasn't been checked. The 2024 highway rise is construction (F44 +$126.6M) and stays under its rule.",
    match: [
      {
        placeId: "2148003",
        years: [2023],
        fields: ["spending.byFunction.police", "spending.byFunction.highways"],
      },
      { placeId: "2148003", years: [2024], fields: ["spending.byFunction.police"] },
    ],
  },
  {
    id: "finding:nashville-2024-property-tax",
    cause: "unexplained",
    reason:
      "Nashville's property tax (T01, reported) falls from $1.68B to $1.09B in survey 2024 with no other revenue rising to match, so general revenue falls 15%. Metro's audited report hasn't been checked; the change may be in what was reported.",
    match: [
      {
        placeId: "4752004",
        years: [2024],
        fields: ["revenue.bySource.property_tax", "revenue.total"],
      },
    ],
  },
  {
    id: "finding:memphis-2024-revenue",
    cause: "unexplained",
    reason:
      "Memphis in survey 2024: other state aid (C89, reported) $169.7M to $479.6M, property tax (T01, reported) $412.9M to $287.3M, federal aid (B89) $128.7M to $60.4M; Census estimated 21 of the 58 items, including all debt items. The audited report hasn't been checked.",
    match: [
      {
        placeId: "4748000",
        years: [2024],
        fields: [
          "revenue.bySource.state_aid",
          "revenue.bySource.property_tax",
          "revenue.bySource.federal_aid",
        ],
      },
    ],
  },
  {
    id: "finding:houston-2024-fire",
    cause: "real_event",
    reason:
      "Houston's fire spending (E24) rises from $497.1M to $1,189.6M in survey 2024 and long-term debt issued (29U) is $1.92B, against $7.7M the year before: about the size and timing of the City's one-time back-pay settlement with its firefighters, paid with judgment bonds in June 2024. The audited report hasn't been checked.",
    match: [{ placeId: "4835000", years: [2024], fields: ["spending.byFunction.fire"] }],
  },
  {
    id: "finding:new-orleans-2023-debt",
    cause: "census_coding",
    reason:
      "New Orleans survey 2024 (fiscal 2023): opening long-term debt (19U) $1.005B, retired (39U) $55.1M, none issued, closing (49U) $619.1M; about $331M of the fall isn't explained by Census's own items. Not confirmed with Census.",
    match: [{ placeId: "2255000", years: [2023], fields: ["debtOutstanding"] }],
  },
  {
    id: "finding:atlanta-2024-interest",
    cause: "unexplained",
    reason:
      "Atlanta's interest on general debt (I89) rises from $168.9M to $440.3M in survey 2024. It includes interest on Hartsfield-Jackson Atlanta International Airport's debt (Census counts airports in general government; airport charges A01 $682.1M); the rise hasn't been checked against the audited report.",
    match: [
      {
        placeId: "1304000",
        years: [2024],
        fields: ["spending.byFunction.interest_on_debt", "spending.total"],
      },
    ],
  },
  {
    id: "finding:wichita-federal-and-state-aid",
    cause: "census_coding",
    reason:
      "Census records no federal aid for Wichita in surveys 2023-2024 (fiscal 2022-2023), while the City's single audits show $406M of federal spending in fiscal 2024; other state aid (C89) doubles each year, $38.5M, $84.5M, $154.6M. Census appears to leave out the City's federal money or count it as state aid; not confirmed with Census.",
    match: [
      {
        placeId: "2079000",
        years: [2022, 2023],
        fields: ["revenue.bySource.state_aid", "revenue.bySource.federal_aid"],
      },
    ],
  },
];
