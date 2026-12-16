// A payroll file's publisher as a sentence names it. The files keep the publisher's own form
// ("City of Seattle, Seattle Department of Human Resources", "Massachusetts Office of the
// Comptroller (CTHRU)"), which the Sources list shows as is; in a sentence that form reads badly,
// above all with a possessive ("City of Seattle, Seattle Department of Human Resources' files").

/** Names a sentence gives "the": a city's or county's, and offices, departments and the like. */
const TAKES_THE =
  /^(City|County|Town|Metropolitan)\b|\b(Office|Department|Division|Government|Controller|Portal|Bureau|Agency|Commission)\b/;

const withThe = (name: string) => (TAKES_THE.test(name) ? `the ${name}` : name);

/**
 * "the Seattle Department of Human Resources" (the department already names its city), "the Human
 * Resources Department of the City of Mesa", "the Massachusetts Office of the Comptroller" (an
 * aside in parentheses left out), "Minnesota Management and Budget" (a name used without "the").
 */
export function publisherInSentence(publisher: string): string {
  const name = publisher.replace(/\s*\([^)]*\)\s*$/, "");
  const comma = name.indexOf(", ");
  if (comma === -1) return withThe(name);
  const org = name.slice(0, comma);
  const unit = name.slice(comma + 2);
  const place = org.replace(/^(City|County|Town|Metropolitan Government) of /, "").split(" ")[0];
  return place !== undefined && unit.includes(place)
    ? withThe(unit)
    : `the ${unit} of ${withThe(org)}`;
}
