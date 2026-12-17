// A place's Capital page, under its Budget tab (/<place>/budget/capital/), for each place with its
// own capital budget, plan or project data (data/capital/<id>.json, schema/capital.ts,
// docs/capital-method.md): per dataset, its periods, and for the lead period every agency and the
// largest projects, side by side on a desktop. Each dataset says, in its publisher's words, what
// its amounts are and how its periods are set.
//
// Capital amounts are plans and authority to spend, not money paid: the page never adds them to
// the checkbook's payments or the operating budget, nor datasets to each other, and says so. An
// agency links to its agency page when the crosswalk's exact keys join it (capital-data.ts).
import type { AgencyEntry } from "../../schema/agencies.ts";
import type { CapitalDataset, CapitalPeriod, CapitalProject } from "../../schema/capital.ts";
import { card, grid, note, pageHead, stack } from "../ui/components/kit.ts";
import { count, money } from "../ui/format.ts";
import { esc as escape } from "../ui/html.ts";
import { agencyPageHref } from "./agencies-paths.ts";
import { pagedAgencies } from "./agencies.ts";
import {
  agencyCapital,
  capitalAgencyLinks,
  capitalFile,
  capitalGap,
  capitalHref,
  capitalTitle,
  leadCapitalPeriod,
} from "./capital-data.ts";
import { extraData } from "./extras-data.ts";
import { reportDateWords } from "./findings-depth-data.ts";
import { seeIt } from "./gap-tabs.ts";
import type { Context } from "./place.ts";
import { chips, sourceChip } from "./receipts.ts";

/** Sources pad names with runs of spaces; a browser shows one. */
const esc = (text: string): string => escape(text.replace(/ {2,}/g, " "));

/** Agencies shown by name in the lead period; the rest are one line. */
const AGENCY_ROWS = 15;

const NOT_PAYMENTS =
  "Capital amounts are plans and authority to spend, not money paid. They are never added to the checkbook's payments or the operating budget, and the datasets here are never added to each other.";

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

/** "Fiscal year 2026-27 (July 2026 to June 2027)" → "Fiscal 2026-27"; others as they are. */
const shortLabel = (p: CapitalPeriod): string =>
  /^Fiscal year (\S+)/.test(p.label) ? `Fiscal ${/^Fiscal year (\S+)/.exec(p.label)![1]}` : p.label;

const heads = (d: CapitalDataset, first: string): string[] => [
  first,
  "Lines",
  d.amountLabel,
  ...(d.secondLabel === null ? [] : [d.secondLabel]),
];

const amounts = (d: CapitalDataset, x: { amount: number; second: number | null }): string[] => [
  esc(money(x.amount)),
  ...(d.secondLabel === null
    ? []
    : [x.second === null ? muted("not given") : esc(money(x.second))]),
];

function periodsCard(c: Context, d: CapitalDataset): string {
  const rows = [...d.periods]
    .reverse()
    .map((p) =>
      row(
        `${esc(shortLabel(p))}${p.planned ? `<span class="st-sub">Planned</span>` : ""}`,
        esc(count(p.count)),
        ...amounts(d, { amount: p.total, second: p.second }),
      ),
    );
  return card({
    title: d.periods.length === 1 ? "The list" : "By year",
    level: 3,
    cap: esc(d.yearDefinition),
    body: table(`${d.name} by period`, heads(d, "Period"), rows),
    foot: chips(
      ...d.sourceIds.map((id) => sourceChip(c.data, id, d.name, [], undefined, "capital")),
    ),
  });
}

function agenciesCard(
  d: CapitalDataset,
  p: CapitalPeriod,
  agencyHref: (n: string) => string | null,
) {
  const shown = p.byAgency.slice(0, AGENCY_ROWS);
  const rest = p.byAgency.slice(AGENCY_ROWS);
  const lines = shown.map((a) =>
    row(
      link(a.name, a.name === "Not recorded" ? null : agencyHref(a.name)),
      esc(count(a.count)),
      ...amounts(d, a),
    ),
  );
  if (rest.length > 0)
    lines.push(
      row(
        muted(`Every other (${count(rest.length)})`),
        esc(count(rest.reduce((s, a) => s + a.count, 0))),
        ...amounts(d, {
          amount: rest.reduce((s, a) => s + a.amount, 0),
          second: d.secondLabel === null ? null : rest.reduce((s, a) => s + (a.second ?? 0), 0),
        }),
      ),
    );
  return card({
    title: `By ${d.agencyField.toLowerCase()}`,
    level: 3,
    cap: esc(p.label),
    body: table(`${d.name} by ${d.agencyField}, ${p.label}`, heads(d, d.agencyField), lines),
  });
}

function projectsCard(d: CapitalDataset, p: CapitalPeriod): string {
  const lines = p.projects.map((x: CapitalProject) =>
    row(
      `${esc(x.name)}<span class="st-sub">${esc(x.agency)}${x.code === null ? "" : ` · ${esc(x.code)}`}</span>`,
      ...amounts(d, x),
    ),
  );
  if (p.otherProjects.count > 0)
    lines.push(
      row(
        muted(`Every other line (${count(p.otherProjects.count)})`),
        ...amounts(d, p.otherProjects),
      ),
    );
  return card({
    title: "Largest lines",
    level: 3,
    cap: `${esc(p.label)}. A line is a project or budget line, as the source lists it.`,
    body: table(
      `Largest lines, ${d.name}, ${p.label}`,
      heads(d, "Project or budget line").filter((h) => h !== "Lines"),
      lines,
    ),
  });
}

function datasetSection(c: Context, d: CapitalDataset, agencyHref: (n: string) => string | null) {
  const p = leadCapitalPeriod(d);
  return stack(
    // One line of source, then the tables; what's counted and the amounts' definitions fold under
    // it, so the first table is on the first screen on desktop.
    `<h2 class="gr-h2" id="cap-${esc(d.id)}">${esc(d.name)}</h2>
<p class="cap">Published by the ${esc(d.publisher)}; the data as of ${esc(reportDateWords(d.asOf))}.</p>
<details class="note-more"><summary>What's counted and what the amounts are</summary><div class="note-more-body"><p class="cap">${esc(d.coverage)}</p>
<p class="cap"><strong>${esc(d.amountLabel)}:</strong> ${esc(d.amountDefinition)}${d.secondDefinition === null ? "" : ` <strong>${esc(d.secondLabel ?? "")}:</strong> ${esc(d.secondDefinition)}`}</p></div></details>`,
    grid(2, periodsCard(c, d), agenciesCard(d, p, agencyHref)),
    projectsCard(d, p),
    d.notes.length === 0
      ? ""
      : note(
          `<ul>${d.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`,
          "Notes on this dataset",
        ),
  );
}

export interface CapitalPage {
  path: string;
  title: string;
  description: string;
  body: string;
}

const govWords = (c: Context): string =>
  c.file.place.kind === "city" ? `${c.name}'s ${c.govNoun}` : `${c.name}'s state government`;

export function capitalPage(c: Context): CapitalPage | null {
  const f = capitalFile(c.data, c.file.place.id);
  if (f === null) return null;
  const crosswalk = extraData(c.data).agencies?.get(c.file.place.id);
  const agencyHref = capitalAgencyLinks(
    c.data,
    c.file,
    pagedAgencies(c).map((a) => ({ entry: a.entry, href: agencyPageHref(c, a.entry.slug) })),
    crosswalk?.agencies ?? [],
  );
  const title = capitalTitle(f);
  const crumbs = `<nav class="pe-crumbs" aria-label="Breadcrumb"><ol><li><a href="/${esc(c.file.place.slug)}/budget/">Budget</a></li><li><span aria-current="page">${esc(title)}</span></li></ol></nav>`;
  const body = `<div class="pe"><div class="gr">${crumbs}${pageHead({
    title,
    sub: `What ${esc(govWords(c))} plans to build and repair, and the money set aside for it, from ${f.datasets.length === 1 ? "its own dataset" : "its own datasets"}: by year, agency and project. ${esc(NOT_PAYMENTS)}`,
  })}${stack(...f.datasets.map((d) => datasetSection(c, d, agencyHref)))}</div></div>`;
  return {
    path: capitalHref(c).slice(1, -1),
    title,
    description: `${title} of ${govWords(c)} by year, agency and project, from its own data. Capital amounts are plans and authority to spend, not payments.`,
    body,
  };
}

/** The Budget tab's line: a link to the page, or why the place's capital data isn't here. */
export function capitalLine(c: Pick<Context, "data" | "file">): string {
  const f = capitalFile(c.data, c.file.place.id);
  if (f !== null) {
    const d = f.datasets[0]!;
    const p = leadCapitalPeriod(d);
    return `<p class="cap gr-link"><a href="${esc(capitalHref(c))}">${esc(capitalTitle(f))}</a>: projects by year and ${esc(d.agencyField.toLowerCase())}, from the ${esc(d.publisher)} (${esc(d.name)}). ${esc(p.label)}: ${esc(money(p.total))}, ${esc(d.amountLabel.toLowerCase())}; plans and authority to spend, not money paid.</p>`;
  }
  const gap = capitalGap(c.data, c.file.place.id);
  if (gap === undefined) return "";
  return `<p class="cap gr-link">Capital budget data isn't on this site: ${esc(gap.text)}${gap.links.length === 0 ? "" : ` ${seeIt(gap).replace(/^<p>|<\/p>$/g, "")}`}</p>`;
}

/** An agency page's card: the agency's capital lines in each dataset, by period. */
export function agencyCapitalCard(
  c: Context,
  entry: AgencyEntry,
  all: readonly AgencyEntry[],
): string {
  const rows = agencyCapital(c.data, c.file, entry, all);
  if (rows.length === 0) return "";
  const body = rows
    .map((a) => {
      const d = a.dataset;
      const lines = [...a.periods].reverse().map(({ period, rows: rs }) =>
        row(
          `${esc(shortLabel(period))}${period.planned ? `<span class="st-sub">Planned</span>` : ""}`,
          esc(count(rs.reduce((s, r) => s + r.count, 0))),
          ...amounts(d, {
            amount: rs.reduce((s, r) => s + r.amount, 0),
            second: d.secondLabel === null ? null : rs.reduce((s, r) => s + (r.second ?? 0), 0),
          }),
        ),
      );
      const lead = a.periods.at(-1)!;
      const projects = lead.rows.flatMap((r) => r.projects).slice(0, 5);
      const list =
        projects.length === 0
          ? ""
          : `<p class="cap">Largest in ${esc(lead.period.label)}: ${projects.map((x) => `${esc(x.name)} (${esc(money(x.amount))})`).join("; ")}.</p>`;
      return `<p class="cap">${esc(d.name)}, as ${esc(a.names.map((n) => `“${n}”`).join(" and "))}. ${esc(d.amountDefinition)}</p>${table(`${d.name} by period`, heads(d, "Period"), lines)}${list}`;
    })
    .join("");
  return card({
    id: "capital",
    title: "Capital",
    cap: `${esc(NOT_PAYMENTS)} <a href="${esc(capitalHref(c))}">Every ${c.file.place.kind === "city" ? "department" : "agency"}'s capital lines</a>.`,
    body,
  });
}
