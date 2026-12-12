// The 50 states and the District of Columbia.
//
// Fiscal years: Census's state finance methodology says "The statistics reflect state government
// fiscal years that end on June 30, except for four states with other ending dates: Alabama and
// Michigan (September 30), New York (March 31), and Texas (August 31)" (FISCAL_YEAR_SOURCE), and
// the fiscal-year-ending field of Census's own directory file (Fin_PID_2024.txt) agrees for every
// state. The District of Columbia's fiscal year runs October 1 to September 30 (D.C. Code
// § 1-204.41, DC_FISCAL_YEAR_SOURCE).

export const FISCAL_YEAR_SOURCE =
  "https://www2.census.gov/programs-surveys/state/technical-documentation/methodology/18_methodology.pdf";
export const DC_FISCAL_YEAR_SOURCE =
  "https://code.dccouncil.gov/us/dc/council/code/sections/1-204.41";

export interface StateInfo {
  fips: string; // "27"
  name: string;
  postal: string; // "MN"
  fiscalYear: { startMonth: number; endMonth: number };
}

const JULY_JUNE = { startMonth: 7, endMonth: 6 } as const;
const OCT_SEPT = { startMonth: 10, endMonth: 9 } as const;

const rows: [string, string, string, { startMonth: number; endMonth: number }?][] = [
  ["01", "Alabama", "AL", OCT_SEPT],
  ["02", "Alaska", "AK"],
  ["04", "Arizona", "AZ"],
  ["05", "Arkansas", "AR"],
  ["06", "California", "CA"],
  ["08", "Colorado", "CO"],
  ["09", "Connecticut", "CT"],
  ["10", "Delaware", "DE"],
  ["11", "District of Columbia", "DC", OCT_SEPT],
  ["12", "Florida", "FL"],
  ["13", "Georgia", "GA"],
  ["15", "Hawaii", "HI"],
  ["16", "Idaho", "ID"],
  ["17", "Illinois", "IL"],
  ["18", "Indiana", "IN"],
  ["19", "Iowa", "IA"],
  ["20", "Kansas", "KS"],
  ["21", "Kentucky", "KY"],
  ["22", "Louisiana", "LA"],
  ["23", "Maine", "ME"],
  ["24", "Maryland", "MD"],
  ["25", "Massachusetts", "MA"],
  ["26", "Michigan", "MI", OCT_SEPT],
  ["27", "Minnesota", "MN"],
  ["28", "Mississippi", "MS"],
  ["29", "Missouri", "MO"],
  ["30", "Montana", "MT"],
  ["31", "Nebraska", "NE"],
  ["32", "Nevada", "NV"],
  ["33", "New Hampshire", "NH"],
  ["34", "New Jersey", "NJ"],
  ["35", "New Mexico", "NM"],
  ["36", "New York", "NY", { startMonth: 4, endMonth: 3 }],
  ["37", "North Carolina", "NC"],
  ["38", "North Dakota", "ND"],
  ["39", "Ohio", "OH"],
  ["40", "Oklahoma", "OK"],
  ["41", "Oregon", "OR"],
  ["42", "Pennsylvania", "PA"],
  ["44", "Rhode Island", "RI"],
  ["45", "South Carolina", "SC"],
  ["46", "South Dakota", "SD"],
  ["47", "Tennessee", "TN"],
  ["48", "Texas", "TX", { startMonth: 9, endMonth: 8 }],
  ["49", "Utah", "UT"],
  ["50", "Vermont", "VT"],
  ["51", "Virginia", "VA"],
  ["53", "Washington", "WA"],
  ["54", "West Virginia", "WV"],
  ["55", "Wisconsin", "WI"],
  ["56", "Wyoming", "WY"],
];

export const STATES: readonly StateInfo[] = rows.map(([fips, name, postal, fy]) => ({
  fips,
  name,
  postal,
  fiscalYear: fy ?? JULY_JUNE,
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

export function stateByName(name: string): StateInfo | undefined {
  const wanted = name.replace(/\s+/g, " ").trim().toLowerCase();
  return STATES.find((s) => s.name.toLowerCase() === wanted);
}
