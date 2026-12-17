// A place's Grants page, under its Payees tab (/<place>/agencies/grants/): grants to
// organizations from up to three records, each labeled by what it covers and never added together
// (data/grants/<id>.json, schema/grants.ts, docs/grants-method.md):
// - the place's checkbook, under the source's own grant codes, with the largest recipients and
//   the paying agencies;
// - federal subawards the state or city government reported passing on (USAspending);
// - the place's own grant-award datasets, where one is built.
// Every place has subawards, so every state and city has the page.
//
// Privacy: the file names organizations only; people and unconfirmed names are one line.
import type {
  CheckbookGrantYear,
  GrantPortal,
  GrantRecipients,
  GrantsFile,
  SubawardFeeder,
} from "../../schema/grants.ts";
import { nameKey } from "../../pipeline/checkbooks/lib/normalize.ts";
import { card, grid, note, pageHead, stack } from "../ui/components/kit.ts";
import { count, money, percent } from "../ui/format.ts";
import { esc as escape } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
import { extraData } from "./extras-data.ts";
import type { Context } from "./place.ts";
import { payeeLedger, payeePageHref, payeePlan } from "./payees.ts";
import { chips, sourceChip } from "./receipts.ts";

/** Sources pad names with runs of spaces; a browser shows one. */
const esc = (text: string): string => escape(text.replace(/ {2,}/g, " "));

export function grantsFile(data: SiteData, id: string): GrantsFile | null {
  return extraData(data).grants?.get(id) ?? null;
}

export const grantsHref = (c: Pick<Context, "file">): string =>
  `/${c.file.place.slug}/agencies/grants/`;

/** Years of each record's table: the latest first. */
const YEAR_ROWS = 10;

// ---------- Links to payee pages ----------

/** A recipient's payee page, when the place's ledger has a page for a payee of the same name. */
export function payeeHrefs(c: Context): (name: string) => string | null {
  const l = payeeLedger(c.data, c.file.place.id);
  if (l === null) return () => null;
  const plan = payeePlan(l);
  const byKey = new Map<string, string>();
  for (const [i, s] of plan.payees) {
    const k = nameKey(l.payees[i]![0]);
    if (k !== "" && !byKey.has(k)) byKey.set(k, payeePageHref(c, s));
  }
  return (name) => byKey.get(nameKey(name)) ?? null;
}

// ---------- Tables ----------

function table(caption: string, heads: readonly string[], rows: readonly string[]): string {
  return `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="st-table gr-table"><caption class="sr">${esc(caption)}</caption><thead><tr>${heads
    .map((h, i) => `<th scope="col"${i > 0 ? ' class="st-num"' : ""}>${esc(h)}</th>`)
    .join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

const row = (head: string, ...cells: string[]): string =>
  `<tr><th scope="row">${head}</th>${cells.map((x) => `<td>${x}</td>`).join("")}</tr>`;

function recipientsTable(
  caption: string,
  r: GrantRecipients,
  hrefOf: (name: string) => string | null,
  words: { other: string; notNamed: string },
): string {
  const lines = r.rows.map((x) => {
    const href = hrefOf(x.name);
    const name = href === null ? esc(x.name) : `<a href="${esc(href)}">${esc(x.name)}</a>`;
    const kind = x.kind === "g" ? `<span class="st-sub">Government</span>` : "";
    return row(`${name}${kind}`, esc(money(x.amount)));
  });
  if (r.otherNamed > 0)
    lines.push(row(`<span class="muted">${esc(words.other)}</span>`, esc(money(r.otherNamed))));
  // USAspending's sums by subrecipient can exceed its own yearly sum (docs/grants-method.md).
  if (r.otherNamed < 0)
    lines.push(
      row(
        `<span class="muted">Less: USAspending's sums by subrecipient exceed its yearly total by</span>`,
        esc(money(r.otherNamed)),
      ),
    );
  if (r.notNamed !== 0)
    lines.push(row(`<span class="muted">${esc(words.notNamed)}</span>`, esc(money(r.notNamed))));
  return table(caption, ["Recipient", "Amount"], lines);
}

// ---------- Feeder 1: the checkbook ----------

const fyShort = (y: number) => `Fiscal ${y}`;

function leadYear<T extends { complete?: boolean; settled?: boolean }>(years: readonly T[]): T {
  const done = years.filter((y) => y.complete ?? y.settled ?? true);
  return done.at(-1) ?? years.at(-1)!;
}

function checkbookSection(c: Context, g: GrantsFile, hrefOf: (n: string) => string | null): string {
  const cb = g.checkbook;
  const gov =
    c.file.place.kind === "city" ? `${c.name}'s ${c.govNoun}` : `${c.name}'s state government`;
  if (cb === null)
    return card({
      id: "gr-checkbook",
      title: "From the checkbook",
      body: `<p class="cap">${esc(c.name)}'s payments aren't on this site yet, so its own grant payments can't be shown. The Payees tab says why.</p>`,
    });
  if (cb.status === "no_field")
    return card({
      id: "gr-checkbook",
      title: "From the checkbook",
      cap: `Payments ${esc(gov)} recorded, under its own grant codes`,
      body: `<p class="cap">Not shown: ${esc(cb.reason)}</p>`,
      foot: chips(
        ...cb.sourceIds
          .slice(-1)
          .map((id) => sourceChip(c.data, id, "Checkbook", [], undefined, "checkbook")),
      ),
    });
  const years = [...cb.years].reverse().slice(0, YEAR_ROWS);
  const lead = leadYear(cb.years);
  const yearRows = years.map((y) =>
    row(
      `${esc(fyShort(y.fiscalYear))}${y.complete ? "" : `<span class="st-sub">So far</span>`}`,
      esc(money(y.total)),
      y.checkbookTotal > 0 ? esc(percent(y.total / y.checkbookTotal)) : "–",
    ),
  );
  const byYear = table(
    `Grants to organizations under the source's grant codes, by fiscal year`,
    ["Year", "Grants", "Share"],
    yearRows,
  );
  const recipients = lead.recipients;
  const agencies = lead.byAgency;
  const included = cb.codes.filter((x) => x.included);
  const left = cb.codes.filter((x) => !x.included);
  const codeList = (xs: typeof cb.codes) =>
    `<ul class="gr-codes">${xs
      .map(
        (x) =>
          `<li><span class="gr-code">${esc(x.code === x.name ? x.name : `${x.code} ${x.name}`)}</span>${x.reason === undefined ? "" : ` <span class="muted">${esc(x.reason)}</span>`}</li>`,
      )
      .join("")}</ul>`;
  const codes = `<details class="gr-more"><summary>Which codes count (${esc(count(included.length))} of the source's ${esc(cb.field.toLowerCase())})</summary>${codeList(included)}${
    left.length === 0
      ? ""
      : `<p class="cap">Counted by the checkbook as grants to organizations, left out here:</p>${codeList(left)}${cb.otherExcludedCodes > 0 ? `<p class="cap">And ${esc(count(cb.otherExcludedCodes))} smaller codes, left out for the same reason.</p>` : ""}`
  }</details>`;
  const chipsRow = chips(
    ...[...new Set(cb.sourceIds)]
      .slice(-1)
      .map((id) =>
        sourceChip(
          c.data,
          id,
          `Checkbook, ${lead.label}`,
          [],
          `Grants to organizations under the codes listed: ${included.map((x) => x.name).join("; ")}`,
          "checkbook",
        ),
      ),
  );
  const leadWords = lead.label;
  return stack(
    `<h2 class="gr-h2" id="gr-checkbook">From ${esc(c.name)}'s checkbook</h2>
<p class="cap">Payments ${esc(gov)} recorded under the codes the source names as grants, aid or subsidies (its field: ${esc(cb.field.toLowerCase())}). ${esc(c.file.place.kind === "city" ? "City" : "State")} money and federal money passed on alike.</p>`,
    grid(
      3,
      card({ title: "By year", level: 3, body: `${byYear}${codes}`, foot: chipsRow }),
      card({
        title: `Largest recipients, ${fyShort(lead.fiscalYear).toLowerCase()}`,
        level: 3,
        cap: esc(leadWords),
        body:
          recipients === null
            ? `<p class="cap">Not shown: the checkbook sums these codes without payees.</p>`
            : recipientsTable(`Largest grant recipients, ${leadWords}`, recipients, hrefOf, {
                other: "Every other organization",
                notNamed: "Not named: people, and names not confirmed as organizations",
              }),
      }),
      card({
        title: `By paying agency, ${fyShort(lead.fiscalYear).toLowerCase()}`,
        level: 3,
        cap: esc(leadWords),
        body:
          agencies === null
            ? `<p class="cap">Not shown: the checkbook sums these codes without agencies.</p>`
            : table(
                `Grants by paying agency, ${leadWords}`,
                ["Agency", "Amount"],
                [
                  ...agencies.rows.map((a) => row(esc(a.name), esc(money(a.amount)))),
                  ...(agencies.other === 0
                    ? []
                    : [
                        row(
                          `<span class="muted">Every other agency</span>`,
                          esc(money(agencies.other)),
                        ),
                      ]),
                ],
              ),
      }),
    ),
  );
}

// ---------- Feeder 2: federal subawards ----------

function subawardSection(
  c: Context,
  s: SubawardFeeder | null,
  hrefOf: (n: string) => string | null,
): string {
  const who =
    c.file.place.kind === "city" ? `${c.name}'s ${c.govNoun}` : `${c.name}'s state agencies`;
  if (s === null)
    return card({
      id: "gr-subawards",
      title: "Federal money passed on",
      body: `<p class="cap">Not shown: the city government couldn't be identified in USAspending, so its subawards can't be selected.</p>`,
    });
  const years = [...s.years].reverse().slice(0, YEAR_ROWS);
  const lead = leadYear(s.years);
  const byYear = table(
    "Federal grant subawards by federal fiscal year",
    ["Year", "Subawards", "Reports"],
    years.map((y) =>
      row(
        `${esc(`Federal ${y.fiscalYear}`)}${y.settled ? "" : `<span class="st-sub">Still being reported</span>`}`,
        esc(money(y.total)),
        y.count === null ? "–" : esc(count(y.count)),
      ),
    ),
  );
  const chip = chips(
    ...s.sourceIds.map((id) =>
      sourceChip(c.data, id, "Federal subawards", [], s.method, "subawards"),
    ),
  );
  return stack(
    `<h2 class="gr-h2" id="gr-subawards">Federal grant money ${esc(who)} passed on</h2>
<p class="cap">Subawards ${esc(who)} reported to USAspending under its federal grants: who it passed federal money on to. Federal money only, and incomplete: primes report only subawards of $30,000 or more, report them themselves, and auditors find reports missing. Federal fiscal years run October to September.</p>`,
    grid(
      3,
      card({ title: "By year", level: 3, body: byYear, foot: chip }),
      card({
        title: `Largest subrecipients, federal ${lead.fiscalYear}`,
        level: 3,
        cap: esc(lead.label),
        body: recipientsTable(`Largest subrecipients, ${lead.label}`, lead.recipients, hrefOf, {
          other: "Every other subrecipient",
          notNamed: "Not named: no recipient name, or not confirmed as an organization",
        }),
      }),
      note(
        `<p>${esc(s.method)}</p><p>A subaward is counted in the year of its date, as the prime reported it; an amount is what the subaward is for, not what has been paid.</p>`,
        "How these are counted",
      ),
    ),
  );
}

// ---------- Feeder 3: the place's own grant datasets ----------

function portalSection(c: Context, p: GrantPortal, hrefOf: (n: string) => string | null): string {
  const years = [...p.years].reverse().slice(0, YEAR_ROWS);
  const lead = p.years.at(-1)!;
  const chip = chips(
    ...p.sourceIds.map((id) => sourceChip(c.data, id, p.name, [], undefined, "grants")),
  );
  return stack(
    `<h2 class="gr-h2" id="gr-${esc(p.id)}">${esc(p.name)}</h2>
<p class="cap">Published by the ${esc(p.publisher)}. ${esc(p.coverage)}</p>`,
    grid(
      2,
      card({
        title: "By year",
        level: 3,
        cap: `The dataset's own years; the latest is ${esc(lead.label)}.`,
        body: table(
          `${p.name} by year`,
          ["Year", "Grants", "Awards"],
          years.map((y) => row(esc(String(y.sortKey)), esc(money(y.total)), esc(count(y.count)))),
        ),
        foot: chip,
      }),
      card({
        title: "Largest grantees",
        level: 3,
        cap: esc(lead.label),
        body: recipientsTable(`Largest grantees, ${lead.label}`, lead.recipients, hrefOf, {
          other: "Every other grantee",
          notNamed: "Not named: people, and names not confirmed as organizations",
        }),
      }),
    ),
  );
}

// ---------- The page ----------

/** One line per record: its latest year, what it says, and what it covers. */
function summary(c: Context, g: GrantsFile): string {
  const lines: string[] = [];
  const cb = g.checkbook?.status === "built" ? g.checkbook : null;
  if (cb !== null) {
    const y: CheckbookGrantYear = leadYear(cb.years);
    lines.push(
      row(
        `<a href="#gr-checkbook">Checkbook grant codes</a>`,
        esc(y.label),
        esc(money(y.total)),
        `Payments under the source's own grant codes: ${c.file.place.kind === "city" ? "city" : "state"} money and federal money passed on`,
      ),
    );
  }
  if (g.subawards !== null) {
    const y = leadYear(g.subawards.years);
    lines.push(
      row(
        `<a href="#gr-subawards">Federal subawards</a>`,
        esc(y.label),
        esc(money(y.total)),
        "Federal grant money passed on, as reported to USAspending; incomplete",
      ),
    );
  }
  for (const p of g.portals) {
    const y = p.years.at(-1)!;
    lines.push(
      row(
        `<a href="#gr-${esc(p.id)}">${esc(p.name)}</a>`,
        esc(y.label),
        esc(money(y.total)),
        esc(p.coverage.split(/\. (?=[A-Z])/)[0]!.replace(/\.$/, "")),
      ),
    );
  }
  if (lines.length === 0) return "";
  return `<div class="st-wrap" tabindex="0" role="region" aria-label="Grants in each record"><table class="st-table gr-table gr-summary"><caption class="sr">Grants to organizations in each record, latest year</caption><thead><tr><th scope="col">Record</th><th scope="col">Year</th><th scope="col" class="st-num">Amount</th><th scope="col">What it covers</th></tr></thead><tbody>${lines.join("")}</tbody></table></div>
<p class="cap">The records overlap and their years differ, so they are never added together: a federal subaward ${esc(c.file.place.kind === "city" ? "the city" : "the state")} passes to a nonprofit is also a payment in its checkbook.</p>`;
}

/** Why the place's own grant-award data isn't here, where that is recorded (data/gaps.json). */
function ownDataGap(c: Context): string {
  const gap = c.data.gaps?.get(`${c.file.place.id} grants`);
  if (gap === undefined) return "";
  const links = gap.links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join(", ");
  return note(
    `<p>${esc(gap.text)}</p>${links === "" ? "" : `<p>See it for yourself: ${links}.</p>`}`,
    "Why its own grant data isn't here",
    2,
  );
}

export interface GrantsPage {
  path: string;
  title: string;
  description: string;
  body: string;
}

export function grantsPage(c: Context): GrantsPage | null {
  const g = grantsFile(c.data, c.file.place.id);
  if (g === null) return null;
  const hrefOf = payeeHrefs(c);
  const crumbs = `<nav class="pe-crumbs" aria-label="Breadcrumb"><ol><li><a href="/${esc(c.file.place.slug)}/agencies/">Payees</a></li><li><span aria-current="page">Grants</span></li></ol></nav>`;
  const head = pageHead({
    title: "Grants to organizations",
    sub: `What ${esc(c.file.place.kind === "city" ? `${c.name}'s ${c.govNoun}` : `${c.name}'s state government`)} granted to nonprofits, businesses and other organizations, from each record that shows it. People are never named.`,
  });
  const body = `<div class="pe"><div class="gr">${crumbs}${head}${stack(
    summary(c, g),
    checkbookSection(c, g, hrefOf),
    subawardSection(c, g.subawards, hrefOf),
    ...g.portals.map((p) => portalSection(c, p, hrefOf)),
    ownDataGap(c),
  )}</div></div>`;
  return {
    path: `${c.file.place.slug}/agencies/grants`,
    title: "Grants to organizations",
    description: `Grants ${c.name}'s government made to organizations: from its checkbook's own grant codes, the federal money it passed on, and its own grant data, each by year with the largest recipients. People are never named.`,
    body,
  };
}

/** The Payees tab's link to the page. */
export function grantsLink(c: Context): string {
  if (grantsFile(c.data, c.file.place.id) === null) return "";
  return `<p class="cap gr-link"><a href="${esc(grantsHref(c))}">Grants to organizations</a>: by year, with the largest recipients, from the checkbook's own grant codes and the federal money ${esc(c.file.place.kind === "city" ? "the city" : "the state")} passed on.</p>`;
}
