// get_grants: grants to organizations for one state or city, from each record that shows them
// (site/ask/grants-facts.ts), kept apart as the Grants page keeps them: the records overlap, so
// they are never added together. Organizations only.
import type { AskGrants } from "./grants-facts.ts";

/** What get_grants answers, given the place's name and its grants facts. */
export function grantsResult(
  name: string,
  grants: AskGrants,
  fiscalYear: number | null,
  dollars: (n: number) => string,
): Record<string, unknown> & { summary: string[]; sources: { label: string; href: string }[] } {
  const summary: string[] = [];
  const records = grants.records.map((r) => {
    const year = fiscalYear === null ? undefined : r.years.find(([y]) => y === fiscalYear);
    const lead = r.years.find(([y]) => y === r.lead)!;
    const shown = year ?? lead;
    summary.push(`${r.name}, ${shown[1]}: ${dollars(shown[2])}.`);
    const top = r.recipients?.rows[0];
    if (shown === lead && top !== undefined)
      summary.push(`Its largest recipient in ${lead[1]} was ${top[0]}: ${dollars(top[1])}.`);
    return {
      record: r.name,
      covers: r.covers,
      years: r.years.map(([y, label, amount, settled]) => ({
        year: y,
        label,
        amount,
        settled_or_complete: settled,
      })),
      ...(year === undefined && fiscalYear !== null
        ? { note: `No year ${fiscalYear} in this record; its latest is shown.` }
        : {}),
      lists_year: lead[1],
      largest_recipients:
        r.recipients === null
          ? "not shown: the source's rows for these codes carry no payees"
          : r.recipients.rows.map(([n, amount, kind]) => ({
              name: n,
              amount,
              kind: kind === "g" ? "government" : "organization",
            })),
      other_recipients: r.recipients?.other ?? null,
      not_named: r.recipients?.notNamed ?? null,
      ...(r.agencies === null
        ? {}
        : { by_paying_agency: r.agencies.map(([n, amount]) => ({ name: n, amount })) }),
    };
  });
  if (grants.checkbookNote !== null)
    summary.push(
      `${name}'s checkbook can't separate grants by its own codes: ${grants.checkbookNote}`,
    );
  summary.push(
    "The records overlap (a federal subaward passed to a nonprofit is also a checkbook payment) and their years differ: never add them together.",
  );
  return {
    place: name,
    unit: "dollars",
    records,
    privacy: "Only organizations are named; payments to people are counted, never named.",
    summary,
    sources: [{ label: `${name}: grants to organizations`, href: grants.href }],
  };
}
