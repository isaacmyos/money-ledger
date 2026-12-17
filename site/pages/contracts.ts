// A place's Contracts page, under its Payees tab (/<place>/agencies/contracts/), for each place
// with contract or purchasing data (data/contracts/<id>.json, schema/contracts.ts,
// docs/contracts-method.md): per dataset, the years with their count and value, and for the lead
// year the largest vendors, every agency and the method or type, side by side on a desktop. Each
// dataset says, in its publisher's words, which year a row counts in and what its amount is.
//
// Contract values are what a contract allows or awards, not money paid: the page never adds them
// to the checkbook's payments, and says so. Vendors are organizations only; a vendor links to its
// payee page when the payee ledger has a page for a payee of the same name (nameKey), and an
// agency to its agency page when the crosswalk's exact keys join it (contracts-data.ts).
import type { ContractDataset, ContractPeriod } from "../../schema/contracts.ts";
import { card, grid, note, pageHead, stack } from "../ui/components/kit.ts";
import { count, money } from "../ui/format.ts";
import { esc as escape } from "../ui/html.ts";
import { agencyPageHref } from "./agencies-paths.ts";
import { pagedAgencies } from "./agencies.ts";
import type { AgencyContracts } from "./contracts-data.ts";
import {
  contractAgencyLinks,
  contractsFile,
  contractsGap,
  contractsHref,
  contractsTitle,
  leadPeriod,
  recordWord,
  valueWord,
} from "./contracts-data.ts";
import { reportDateWords } from "./findings-depth-data.ts";
import { seeIt } from "./gap-tabs.ts";
import { payeeHrefs } from "./grants.ts";
import { extraData } from "./extras-data.ts";
import type { Context } from "./place.ts";
import { chips, sourceChip } from "./receipts.ts";

/** Sources pad names with runs of spaces; a browser shows one. */
const esc = (text: string): string => escape(text.replace(/ {2,}/g, " "));

/** Agencies shown by name in the lead year; the rest are one line. */
const AGENCY_ROWS = 15;

const NOT_PAYMENTS =
  "Contract values are what a contract allows or awards, not money paid. They are never added to the checkbook's payments, and the datasets here are never added to each other.";

function table(caption: string, heads: readonly string[], rows: readonly string[]): string {
  return `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="st-table gr-table"><caption class="sr">${esc(caption)}</caption><thead><tr>${heads
    .map((h, i) => `<th scope="col"${i > 0 ? ' class="st-num"' : ""}>${esc(h)}</th>`)
    .join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

const row = (head: string, ...cells: string[]): string =>
  `<tr><th scope="row">${head}</th>${cells.map((x) => `<td>${x}</td>`).join("")}</tr>`;

const muted = (s: string) => `<span class="muted">${esc(s)}</span>`;
const link = (name: string, href: string | null) =>
  href === null ? esc(name) : `<a href="${esc(href)}">${esc(name)}</a>`;

/** "Fiscal year 2026 (July 2025 to June 2026)" → "Fiscal 2026"; "Calendar year 2026" → "2026". */
const shortLabel = (p: ContractPeriod): string =>
  /^Active on /.test(p.label)
    ? p.label
    : /^Fiscal year (\d{4})/.test(p.label)
      ? `Fiscal ${p.year}`
      : String(p.year);

function yearsCard(c: Context, d: ContractDataset): string {
  const rows = [...d.periods]
    .reverse()
    .map((p) =>
      row(
        `${esc(shortLabel(p))}${p.complete ? "" : `<span class="st-sub">${d.basis === "committed" ? "Not final" : "So far"}</span>`}`,
        esc(count(p.count)),
        esc(money(p.total)),
      ),
    );
  const unit =
    d.record === "purchasing" ? "Lines" : d.record === "purchase_orders" ? "Orders" : "Contracts";
  return card({
    title: d.basis === "active" ? "The list" : "By year",
    level: 3,
    cap: esc(d.yearDefinition),
    body: table(`${d.name} by year`, ["Year", unit, valueWord(d)], rows),
    foot: chips(
      ...d.sourceIds.map((id) =>
        sourceChip(c.data, id, `${d.name}, every year`, [], undefined, "contracts"),
      ),
    ),
  });
}

function vendorsCard(d: ContractDataset, p: ContractPeriod, hrefOf: (n: string) => string | null) {
  const v = p.vendors;
  const lines = v.rows.map((x) =>
    row(
      `${link(x.name, hrefOf(x.name))}${x.kind === "g" ? `<span class="st-sub">Government</span>` : ""}`,
      esc(count(x.count)),
      esc(money(x.amount)),
    ),
  );
  if (v.otherNamed !== 0)
    lines.push(row(muted("Every other organization"), "", esc(money(v.otherNamed))));
  if (v.notNamed !== 0 || v.notNamedCount > 0)
    lines.push(
      row(
        muted("Not named: people, names not confirmed as organizations, and rows with no vendor"),
        esc(count(v.notNamedCount)),
        esc(money(v.notNamed)),
      ),
    );
  return card({
    title: "Largest vendors",
    level: 3,
    cap: `${esc(p.label)}. Organizations only; people are never named.`,
    body: table(`Largest vendors, ${d.name}, ${p.label}`, ["Vendor", "Count", valueWord(d)], lines),
  });
}

function agenciesCard(
  d: ContractDataset,
  p: ContractPeriod,
  agencyHref: (n: string) => string | null,
): string {
  if (p.byAgency === null)
    return card({
      title: "By agency",
      level: 3,
      body: `<p class="cap">Not shown: the dataset has no department or agency field.</p>`,
    });
  const shown = p.byAgency.slice(0, AGENCY_ROWS);
  const rest = p.byAgency.slice(AGENCY_ROWS);
  const lines = shown.map((a) =>
    row(
      link(a.name, a.name === "Not recorded" ? null : agencyHref(a.name)),
      esc(count(a.count)),
      esc(money(a.amount)),
    ),
  );
  if (rest.length > 0)
    lines.push(
      row(
        muted(`Every other (${count(rest.length)})`),
        esc(count(rest.reduce((s, a) => s + a.count, 0))),
        esc(money(rest.reduce((s, a) => s + a.amount, 0))),
      ),
    );
  return card({
    title: `By ${(d.agencyField ?? "agency").toLowerCase()}`,
    level: 3,
    cap: esc(p.label),
    body: table(
      `${d.name} by ${d.agencyField ?? "agency"}, ${p.label}`,
      [d.agencyField ?? "Agency", "Count", valueWord(d)],
      lines,
    ),
  });
}

function methodsCard(d: ContractDataset, p: ContractPeriod): string {
  if (p.byMethod === null || d.methodField === null) return "";
  const m = p.byMethod;
  const lines = m.rows.map((x) => row(esc(x.name), esc(count(x.count)), esc(money(x.amount))));
  if (m.other !== 0 || m.otherCount > 0)
    lines.push(row(muted("Every other"), esc(count(m.otherCount)), esc(money(m.other))));
  return card({
    title: `By ${d.methodField.toLowerCase()}`,
    level: 3,
    cap: esc(p.label),
    body: table(
      `${d.name} by ${d.methodField}, ${p.label}`,
      [d.methodField, "Count", valueWord(d)],
      lines,
    ),
  });
}

function datasetSection(
  c: Context,
  d: ContractDataset,
  hrefOf: (n: string) => string | null,
  agencyHref: (n: string) => string | null,
): string {
  const p = leadPeriod(d);
  return stack(
    // One line of source, then the tables; what's counted and what the amounts mean fold under
    // it, so the first table is on the first screen on desktop (the definitions run to 100 words).
    `<h2 class="gr-h2" id="ct-${esc(d.id)}">${esc(d.name)}</h2>
<p class="cap">Published by the ${esc(d.publisher)}; the data as of ${esc(reportDateWords(d.asOf))}.</p>
<details class="note-more"><summary>What's counted and what the amounts are</summary><div class="note-more-body"><p class="cap">${esc(d.coverage)}</p>
<p class="cap"><strong>What the amounts are:</strong> ${esc(d.valueDefinition)}</p></div></details>`,
    // Shorter lists beside each other first, then the long vendor list beside the methods.
    grid(2, yearsCard(c, d), agenciesCard(d, p, agencyHref)),
    grid(2, vendorsCard(d, p, hrefOf), methodsCard(d, p)),
    d.notes.length === 0
      ? ""
      : note(
          `<ul>${d.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`,
          "Notes on this dataset",
        ),
  );
}

export interface ContractsPage {
  path: string;
  title: string;
  description: string;
  body: string;
}

const govWords = (c: Context): string =>
  c.file.place.kind === "city" ? `${c.name}'s ${c.govNoun}` : `${c.name}'s state government`;

export function contractsPage(c: Context): ContractsPage | null {
  const f = contractsFile(c.data, c.file.place.id);
  if (f === null) return null;
  const hrefOf = payeeHrefs(c);
  const crosswalk = extraData(c.data).agencies?.get(c.file.place.id);
  const agencyHref = contractAgencyLinks(
    c.data,
    c.file,
    pagedAgencies(c).map((a) => ({ entry: a.entry, href: agencyPageHref(c, a.entry.slug) })),
    crosswalk?.agencies ?? [],
  );
  const title = contractsTitle(f);
  const crumbs = `<nav class="pe-crumbs" aria-label="Breadcrumb"><ol><li><a href="/${esc(c.file.place.slug)}/agencies/">Payees</a></li><li><span aria-current="page">${title}</span></li></ol></nav>`;
  const head = pageHead({
    title,
    sub: `What ${esc(govWords(c))} agreed to buy and from whom, from ${f.datasets.length === 1 ? "its own dataset" : "its own datasets"}: by year, agency, vendor and method. ${esc(NOT_PAYMENTS)}`,
  });
  const body = `<div class="pe"><div class="gr">${crumbs}${head}${stack(
    ...f.datasets.map((d) => datasetSection(c, d, hrefOf, agencyHref)),
  )}</div></div>`;
  return {
    path: contractsHref(c).slice(1, -1),
    title,
    description: `${title} of ${govWords(c)} by year, agency, vendor and method, from its own data. Contract values are not payments.`,
    body,
  };
}

/** The amount in a phrase: "the most the contracts allow", "committed", "contract amounts". */
const valuePhrase = (d: ContractDataset): string =>
  d.value === "ceiling"
    ? "the most the contracts allow"
    : d.value === "committed"
      ? d.record === "purchase_orders"
        ? "amounts ordered"
        : "purchasing committed"
      : "amounts awarded";

/** The Payees tab's line: a link to the page, or why the place's contracts aren't here. */
export function contractsLine(c: Pick<Context, "data" | "file">): string {
  const f = contractsFile(c.data, c.file.place.id);
  if (f !== null) {
    const d = f.datasets[0]!;
    const p = leadPeriod(d);
    const by =
      d.basis === "active"
        ? `one list of open ${recordWord(d)}${d.agencyField === null ? ", by vendor" : ", by agency and vendor"}`
        : `${recordWord(d)} by year, ${d.agencyField === null ? "" : "agency, "}vendor${d.methodField === null ? "" : " and type"}`;
    return `<p class="cap gr-link"><a href="${esc(contractsHref(c))}">${esc(contractsTitle(f))}</a>: ${esc(by)}, from the ${esc(d.publisher)} (${esc(d.name)}). ${esc(p.label)}: ${esc(money(p.total))}, ${esc(valuePhrase(d))}, not money paid.</p>`;
  }
  const gap = contractsGap(c.data, c.file.place.id);
  if (gap === undefined) return "";
  return `<p class="cap gr-link">Contracts aren't on this site: ${esc(gap.text)}${gap.links.length === 0 ? "" : ` ${seeIt(gap).replace(/^<p>|<\/p>$/g, "")}`}</p>`;
}

/** An agency page's card: the agency's contracts in each dataset, by year. */
export function agencyContractsCard(c: Context, rows: readonly AgencyContracts[]): string {
  if (rows.length === 0) return "";
  const body = rows
    .map((a) => {
      const d = a.dataset;
      const lines = [...a.years]
        .reverse()
        .map((y) =>
          row(
            `${esc(/^Fiscal year (\d{4})/.test(y.label) ? `Fiscal ${y.year}` : /^Active on/.test(y.label) ? y.label : String(y.year))}${y.complete ? "" : `<span class="st-sub">So far</span>`}`,
            esc(count(y.count)),
            esc(money(y.amount)),
          ),
        );
      return `<p class="cap">${esc(d.name)}, as ${esc(a.names.map((n) => `“${n}”`).join(" and "))}. ${esc(d.valueDefinition)}</p>${table(`${d.name} by year`, ["Year", "Count", valueWord(d)], lines)}`;
    })
    .join("");
  return card({
    id: "contracts",
    title: "Contracts",
    cap: `${esc(NOT_PAYMENTS)} <a href="${esc(contractsHref(c))}">Every agency's contracts</a>.`,
    body,
  });
}
