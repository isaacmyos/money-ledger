// Grants to organizations for Ask AI's get_grants (tools/grants.ts), from the same file
// as the Grants page (data/grants/<id>.json, site/pages/grants.ts): each record's years and, for
// its latest settled year, the largest recipients and paying agencies. Organizations only.
import type { GrantRecipients, GrantsFile } from "../../schema/grants.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../pages/data.ts";
import { grantsFile, grantsHref } from "../pages/grants.ts";
import { lastOf } from "../../shared/must.ts";

/** Recipients kept per record: enough to answer from; the page has the rest. */
const ASK_RECIPIENTS = 15;

export interface AskGrantRecipients {
  /** [name, amount, "o" | "g"], largest first. */
  rows: [string, number, "o" | "g"][];
  other: number;
  notNamed: number;
}

export interface AskGrantRecord {
  /** "checkbook", "subawards" or a grant dataset's id. */
  id: string;
  name: string;
  covers: string;
  /** [year, label, amount, settled or complete]. */
  years: [number, string, number, boolean][];
  /** The year the lists are for: the latest settled or complete one. */
  lead: number;
  recipients: AskGrantRecipients | null;
  /** [agency, amount], largest first; checkbook only. */
  agencies: [string, number][] | null;
}

export interface AskGrants {
  href: string;
  records: AskGrantRecord[];
  /** Why the checkbook shows no grants by its own codes, when it doesn't. */
  checkbookNote: string | null;
}

const recipientsOf = (r: GrantRecipients | null): AskGrantRecipients | null =>
  r === null
    ? null
    : {
        rows: r.rows.slice(0, ASK_RECIPIENTS).map((x) => [x.name, x.amount, x.kind]),
        other: r.otherNamed + r.rows.slice(ASK_RECIPIENTS).reduce((s, x) => s + x.amount, 0),
        notNamed: r.notNamed,
      };

export function askGrants(data: SiteData, file: PlaceFile): AskGrants | null {
  const g: GrantsFile | null = grantsFile(data, file.place.id);
  if (g === null) return null;
  const records: AskGrantRecord[] = [];
  const cb = g.checkbook;
  if (cb?.status === "built") {
    const lead = [...cb.years].reverse().find((y) => y.complete) ?? lastOf(cb.years);
    records.push({
      id: "checkbook",
      name: "Checkbook payments under the source's own grant codes",
      covers: `Payments under the codes the source's ${cb.field.toLowerCase()} names as grants, aid or subsidies (${cb.codes
        .filter((x) => x.included)
        .slice(0, 5)
        .map((x) => x.name)
        .join("; ")}). State or city money and federal money passed on alike.`,
      years: cb.years.map((y) => [y.fiscalYear, y.label, y.total, y.complete]),
      lead: lead.fiscalYear,
      recipients: recipientsOf(lead.recipients),
      agencies: lead.byAgency === null ? null : lead.byAgency.rows.map((a) => [a.name, a.amount]),
    });
  }
  if (g.subawards !== null) {
    const s = g.subawards;
    const lead = [...s.years].reverse().find((y) => y.settled) ?? lastOf(s.years);
    records.push({
      id: "subawards",
      name: "Federal grant subawards reported to USAspending",
      covers: `${s.method} Federal money only, and incomplete: primes report subawards of $30,000 or more themselves.`,
      years: s.years.map((y) => [y.fiscalYear, y.label, y.total, y.settled]),
      lead: lead.fiscalYear,
      recipients: recipientsOf(lead.recipients),
      agencies: null,
    });
  }
  for (const p of g.portals) {
    const lead = lastOf(p.years);
    records.push({
      id: p.id,
      name: `${p.name} (${p.publisher})`,
      covers: p.coverage,
      years: p.years.map((y) => [y.sortKey, y.label, y.total, true]),
      lead: lead.sortKey,
      recipients: recipientsOf(lead.recipients),
      agencies: null,
    });
  }
  return {
    href: grantsHref({ file }),
    records,
    checkbookNote: cb?.status === "no_field" ? cb.reason : null,
  };
}
