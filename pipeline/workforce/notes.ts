// The plain-English notes records carry, and the labels data/workforce/functions.json gives.

export const LABELS: Record<string, string> = {
  functionLines:
    "byFunction.lines: ft full-time employees, pt part-time employees, fte full-time equivalent (null: not reported), ftPay and ptPay full-time and part-time March payroll in whole dollars. A function Census doesn't list for a government is a recorded zero.",
  payPeriod:
    "Employees and payroll are for the pay period that includes March 12 of the year (Census Annual Survey of Public Employment & Payroll).",
  marchPayroll:
    "March payroll: gross pay for one 31-day month (March), in whole dollars, as Census publishes it. It is not annual pay, and Census does not annualize it.",
  fullTimeEquivalent:
    "Full-time equivalent: Census's estimate of full-time employees plus part-time employees converted to full-time terms. From 2019 Census computes it with a model instead of from part-time hours, so 2019 on isn't strictly comparable with earlier years.",
  employeesPer10kResidents:
    "Full-time plus part-time employees per 10,000 residents, using Census's July 1 population estimate for the same calendar year. One decimal place.",
  fullTimeEquivalentPer10kResidents:
    "Full-time equivalent employees per 10,000 residents, same-year July 1 population estimate. One decimal place.",
  averageFullTimeMarchPay:
    "Average full-time pay for March: full-time March payroll divided by full-time employees, in whole dollars. One month's pay, not an annual salary.",
  state_government: "The state government alone: all its agencies, universities and hospitals.",
  state_and_local:
    "The state government plus every local government in the state (counties, cities, townships, special districts and school districts). Census estimates local governments from a sample except in years ending in 2 and 7.",
  city_government:
    "The city government alone, as Census reports it in its Individual Unit Files. Separate school districts, transit and housing authorities and other special districts are not included.",
};

export const NOTES = {
  dcStateGovernment:
    "Not applicable: this survey files the District of Columbia's government as a municipal (local) government, so Census's state government table has no figures for DC. Its employees are in the state-and-local figures.",
  unitDisclaimer:
    "From Census's Individual Unit Files. Census reviews unit data to build state totals, not as a time series for one government, so year-to-year changes for one city deserve caution.",
  noFteInUnitFiles:
    "Full-time equivalent: not reported. Census's Individual Unit Files carry it only through 2018.",
  dependentSchools: (share: number) =>
    `Includes elementary and secondary school employees (${Math.round(share * 100)}% of full-time employees): Census counts this city's public school system as part of the city government.`,
  mostlyImputed: (share: number) =>
    `Census estimated (imputed) ${Math.round(share * 100)}% of this government's full-time employees for want of a survey response.`,
  notInFile: (year: number) =>
    `Not reported: this government isn't in Census's ${year} Individual Unit Files (a sample year).`,
  fteGap: (gap: number, total: number) =>
    `Census's total full-time equivalent (${total.toLocaleString("en-US")}) is ${Math.abs(gap).toLocaleString("en-US")} ${gap > 0 ? "more" : "less"} than the sum of its functions; Census estimates the total separately. Both are shown as published.`,
};
