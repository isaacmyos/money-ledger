// Census's survey years and the fiscal years they cover, for the city pipeline and the local
// governments page alike.

/** The year a fiscal year ends, for a survey year: Census's survey year Y covers fiscal years
 *  ending July 1 of Y-1 through June 30 of Y (2024 methodology, "Reference period"). */
export function fiscalYearEnding(surveyYear: number, endMonth: number): number {
  return endMonth <= 6 ? surveyYear : surveyYear - 1;
}
