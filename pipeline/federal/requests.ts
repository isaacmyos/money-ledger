import { FISCAL_DATA_BASE } from "./config.ts";

const page = "page[size]=10000&sort=src_line_nbr";

export const latestRecordDateUrl = (endpoint: string): string =>
  `${FISCAL_DATA_BASE}/${endpoint}?sort=-record_date&page[size]=1&fields=record_date`;

const atDate = (endpoint: string, date: string): string =>
  `${FISCAL_DATA_BASE}/${endpoint}?filter=record_date:eq:${date}&${page}`;

export const MTS_T9 = "accounting/mts/mts_table_9";
export const MTS_T1 = "accounting/mts/mts_table_1";
export const MSPD_T1 = "debt/mspd/mspd_table_1";

export const table9Url = (date: string): string => atDate(MTS_T9, date);
export const table1Url = (date: string): string => atDate(MTS_T1, date);
export const mspdUrl = (date: string): string => atDate(MSPD_T1, date);

export const fiscalYearEnd = (fiscalYear: number): string => `${fiscalYear}-09-30`;

/** Last day of the same calendar month one year before an ISO month-end date. */
export function sameMonthLastYear(date: string): string {
  const year = Number(date.slice(0, 4)) - 1;
  const month = Number(date.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** Treasury's fiscal year starts in October. */
export function fiscalYearOf(date: string): number {
  const year = Number(date.slice(0, 4));
  return Number(date.slice(5, 7)) >= 10 ? year + 1 : year;
}

/** Calendar months of a fiscal year in order, up to and including the given calendar month. */
export function fiscalMonthsThrough(calendarMonth: number): number[] {
  const order = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  return order.slice(0, order.indexOf(calendarMonth) + 1);
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const monthLabel = (date: string): string =>
  `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
