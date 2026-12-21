// The 50 states and the District of Columbia: the one state table every pipeline reads.
//
// Fiscal years: Census's state finance methodology says "The statistics reflect state government
// fiscal years that end on June 30, except for four states with other ending dates: Alabama and
// Michigan (September 30), New York (March 31), and Texas (August 31)" (FISCAL_YEAR_SOURCE), and
// the fiscal-year-ending field of Census's own directory file (Fin_PID_2024.txt) agrees for every
// state. The District of Columbia's fiscal year runs October 1 to September 30 (D.C. Code
// § 1-204.41, DC_FISCAL_YEAR_SOURCE).
//
// FAC UEI: the Unique Entity ID under which the state's primary government files its single audit
// with the Federal Audit Clearinghouse (pipeline/transparency/fac.ts). The Volcker Alliance's
// workbook (pipeline/transparency/volcker.ts) names the 50 states as `name` does; it has no DC.

export const FISCAL_YEAR_SOURCE =
  "https://www2.census.gov/programs-surveys/state/technical-documentation/methodology/18_methodology.pdf";
export const DC_FISCAL_YEAR_SOURCE =
  "https://code.dccouncil.gov/us/dc/council/code/sections/1-204.41";

export interface StateInfo {
  fips: string; // "27"
  name: string;
  postal: string; // "MN"
  fiscalYear: { startMonth: number; endMonth: number };
  /** The primary government's FAC auditee UEI; null where fac.ts finds it by name. */
  facUei: string | null;
}

const JULY_JUNE = { startMonth: 7, endMonth: 6 } as const;
const OCT_SEPT = { startMonth: 10, endMonth: 9 } as const;

const rows: [string, string, string, string | null, { startMonth: number; endMonth: number }?][] = [
  ["01", "Alabama", "AL", "G3BHWLLFFLD4", OCT_SEPT],
  ["02", "Alaska", "AK", "V51BY26T73M5"],
  ["04", "Arizona", "AZ", "E5ARSPNBRNT7"],
  ["05", "Arkansas", "AR", "KV6CGYPGAQN8"],
  ["06", "California", "CA", "RN15SP9CPJE6"],
  ["08", "Colorado", "CO", "V4FMY71FYXZ6"],
  ["09", "Connecticut", "CT", "DXEZB37UP7Q9"],
  ["10", "Delaware", "DE", "NC8UMSACCLN5"],
  ["11", "District of Columbia", "DC", "SJ9QS4MQKJ17", OCT_SEPT],
  ["12", "Florida", "FL", "LR3CBBHMAXM5"],
  ["13", "Georgia", "GA", "R96RFDTXEFG9"],
  ["15", "Hawaii", "HI", "HKK5YY1DWYM3"], // filed by the Dept. of Accounting and General Services
  ["16", "Idaho", "ID", "W1N3LFTZ82K4"],
  ["17", "Illinois", "IL", "GQ46SB5L2HK4"],
  ["18", "Indiana", "IN", "LK34C47QFQC5"],
  ["19", "Iowa", "IA", "RYDDMCDJBYM8"],
  ["20", "Kansas", "KS", "DAWZVD5DY466"],
  ["21", "Kentucky", "KY", "VK2DNC86A4Q2"],
  ["22", "Louisiana", "LA", "D3LYFCJXMRS5"],
  ["23", "Maine", "ME", "ZUFJEU4NMK52"],
  ["24", "Maryland", "MD", "EJEEH8S7HW17"],
  ["25", "Massachusetts", "MA", "FXV5JB3EPZ99"],
  ["26", "Michigan", "MI", "LZ4AWL9J6LP4", OCT_SEPT],
  ["27", "Minnesota", "MN", "PYK7WKBV8DJ5"],
  ["28", "Mississippi", "MS", "KNDBTMFBXDV7"],
  ["29", "Missouri", "MO", "K3LWE6J8CUE6"],
  ["30", "Montana", "MT", "KW2LA3N6EY79"],
  ["31", "Nebraska", "NE", "ZNXUM59GJ8B9"],
  ["32", "Nevada", "NV", "YJ6NQLK19S78"],
  ["33", "New Hampshire", "NH", "NCRMJ9KJ3S58"],
  ["34", "New Jersey", "NJ", "JG4LGB66LJ88"],
  ["35", "New Mexico", "NM", null], // not an entity_type=state row in FAC; fac.ts finds it by name
  ["36", "New York", "NY", "DKBAJQ45GQS8", { startMonth: 4, endMonth: 3 }],
  ["37", "North Carolina", "NC", "W3ARDFLUVZR3"],
  ["38", "North Dakota", "ND", "KADSKJ11BLH5"],
  ["39", "Ohio", "OH", "PHM7QMAK51R4"],
  ["40", "Oklahoma", "OK", "KVJUFT3L9K14"],
  ["41", "Oregon", "OR", "X5QGNEC5ASH4"],
  ["42", "Pennsylvania", "PA", "TN75GJE1S7G3"],
  ["44", "Rhode Island", "RI", "NSA8T7PLC9K3"],
  ["45", "South Carolina", "SC", "SJQQPFZKKCV1"],
  ["46", "South Dakota", "SD", "PA32TLEZLKH7"],
  ["47", "Tennessee", "TN", "KBJAXWVMDZQ6"],
  ["48", "Texas", "TX", "JCJBPTJXYXH9", { startMonth: 9, endMonth: 8 }],
  ["49", "Utah", "UT", "Z17TDWP12G31"],
  ["50", "Vermont", "VT", "N6NLYNQ42J87"],
  ["51", "Virginia", "VA", "SN41W3MGWGV3"],
  ["53", "Washington", "WA", "GCU8PW8ZDXN8"],
  ["54", "West Virginia", "WV", "JNZ3AKDC5Y94"],
  ["55", "Wisconsin", "WI", "EQL7FFLJRC99"],
  ["56", "Wyoming", "WY", "MMAZGB3ERDF5"],
];

export const STATES: readonly StateInfo[] = rows.map(([fips, name, postal, facUei, fy]) => ({
  fips,
  name,
  postal,
  fiscalYear: fy ?? JULY_JUNE,
  facUei,
}));

export const DC_FIPS = "11";

/**
 * Before 2017 Census finance files number the states 01-51 in alphabetical order of name, with
 * the District of Columbia as 09 (see the 2012-2016 technical documentation). Our list is
 * already in that order, so the alphabetical code is the 1-based position.
 */
export function fipsFromCensusAlphaCode(code: string): string | undefined {
  if (code === "00") return "00";
  return STATES[Number(code) - 1]?.fips;
}

/** The state (or DC) with this two-digit FIPS code; an error for any other code. */
export function stateByFips(fips: string): StateInfo {
  const state = STATES.find((s) => s.fips === fips);
  if (state === undefined) throw new Error(`No state has FIPS code ${fips}`);
  return state;
}

export function stateByName(name: string): StateInfo | undefined {
  const wanted = name.replace(/\s+/g, " ").trim().toLowerCase();
  return STATES.find((s) => s.name.toLowerCase() === wanted);
}
