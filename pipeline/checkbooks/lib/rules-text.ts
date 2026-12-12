// The privacy rules as recorded in every checkbook file's redaction log, so the file itself says
// what was withheld and why. The code that enforces them is privacy.ts and person.ts.
export const PRIVACY_RULES: string[] = [
  "Individuals are never named. A payee is counted under 'Payments to individuals (names not shown)' when the state marks it as a person (an entity type such as 'Individual - Sole Proprietor'), when the state withheld the name ('Undisclosed', 'Masked to protect Not Public Data'), or when the name reads as a person's (pipeline/checkbooks/lib/person.ts).",
  "Organizations are named only as recorded payees, and only on positive evidence that they are organizations: a legal form or an institutional word in the name, the state's own entity type, or a reviewed list kept per state.",
  "A top payee without that evidence is held back, counted with all other payees, and logged here as 'unverified_name_held'.",
  "No salaries of individuals: payroll is not part of a checkbook, and any payment to a person, in any category, is only counted in the individuals total.",
  "Bulk lines the state records without a payee are shown as not itemized, under the state's own label.",
  "namesDigest is the sha256 of the withheld names (normalized, sorted, one per line), so an auditor holding the raw files can confirm the set without the names being published.",
];
