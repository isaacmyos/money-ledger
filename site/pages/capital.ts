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
import { dataRow, dataTable, linkOr, muted } from "../ui/components/data-table.ts";
import { esc, escText } from "../ui/html.ts";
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

/** Agencies shown by name in the lead period; the rest are one line. */
const AGENCY_ROWS = 15;

const NOT_PAYMENTS =
  "Capital amounts are plans and authority to spend, not money paid. They are never added to the checkbook's payments or the operating budget, and the datasets here are never added to each other.";

/** "Fiscal year 2026-27 (July 2026 to June 2027)" → "Fiscal 2026-27"; others as they are. */
function shortLabel(p: CapitalPeriod): string {
  const year = /^Fiscal year (\S+)/.exec(p.label)?.[1];
  return year === undefined ? p.label : `Fiscal ${year}`;
}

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
      dataRow(
        `${escText(shortLabel(p))}${p.planned ? `<span class="st-sub">Planned</span>` : ""}`,
        esc(count(p.count)),
        ...amounts(d, { amount: p.total, second: p.second }),
      ),
    );
  return card({
    title: d.periods.length === 1 ? "The list" : "By year",
    level: 3,
    cap: escText(d.yearDefinition),
    body: dataTable({
      caption: `${d.name} by period`,
      heads: heads(d, "Period"),
      rows,
      className: "gr-table",
    }),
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
    dataRow(
      linkOr(a.name, a.name === "Not recorded" ? null : agencyHref(a.name)),
      esc(count(a.count)),
      ...amounts(d, a),
    ),
  );
  if (rest.length > 0)
    lines.push(
      dataRow(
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
    cap: escText(p.label),
    body: dataTable({
      caption: `${d.name} by ${d.agencyField}, ${p.label}`,
      heads: heads(d, d.agencyField),
      rows: lines,
      className: "gr-table",
    }),
  });
}

function projectsCard(d: CapitalDataset, p: CapitalPeriod): string {
  const lines = p.projects.map((x: CapitalProject) =>
    dataRow(
      `${escText(x.name)}<span class="st-sub">${escText(x.agency)}${x.code === null ? "" : ` · ${escText(x.code)}`}</span>`,
      ...amounts(d, x),
    ),
  );
  if (p.otherProjects.count > 0)
    lines.push(
      dataRow(
        muted(`Every other line (${count(p.otherProjects.count)})`),
        ...amounts(d, p.otherProjects),
      ),
    );
  return card({
    title: "Largest lines",
    level: 3,
    cap: `${escText(p.label)}. A line is a project or budget line, as the source lists it.`,
    body: dataTable({
      caption: `Largest lines, ${d.name}, ${p.label}`,
      heads: heads(d, "Project or budget line").filter((h) => h !== "Lines"),
      rows: lines,
      className: "gr-table",
    }),
  });
}

function datasetSection(c: Context, d: CapitalDataset, agencyHref: (n: string) => string | null) {
  const p = leadCapitalPeriod(d);
  return stack(
    // One line of source, then the tables; what's counted and the amounts' definitions fold under
    // it, so the first table is on the first screen on desktop.
    `<h2 class="gr-h2" id="cap-${escText(d.id)}">${escText(d.name)}</h2>
<p class="cap">Published by the ${escText(d.publisher)}; the data as of ${escText(reportDateWords(d.asOf))}.</p>
<details class="note-more"><summary>What's counted and what the amounts are</summary><div class="note-more-body"><p class="cap">${escText(d.coverage)}</p>
<p class="cap"><strong>${escText(d.amountLabel)}:</strong> ${escText(d.amountDefinition)}${d.secondDefinition === null ? "" : ` <strong>${escText(d.secondLabel ?? "")}:</strong> ${escText(d.secondDefinition)}`}</p></div></details>`,
    grid(2, periodsCard(c, d), agenciesCard(d, p, agencyHref)),
    projectsCard(d, p),
    d.notes.length === 0
      ? ""
      : note(
          `<ul>${d.notes.map((n) => `<li>${escText(n)}</li>`).join("")}</ul>`,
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
    sub: `What ${esc(govWords(c))} plans to build and repair, and the money set aside for it, from ${f.datasets.length === 1 ? "its own dataset" : "its own datasets"}: by year, agency and project. ${escText(NOT_PAYMENTS)}`,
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
    return `<p class="cap gr-link"><a href="${escText(capitalHref(c))}">${escText(capitalTitle(f))}</a>: projects by year and ${escText(d.agencyField.toLowerCase())}, from the ${escText(d.publisher)} (${escText(d.name)}). ${escText(p.label)}: ${esc(money(p.total))}, ${escText(d.amountLabel.toLowerCase())}; plans and authority to spend, not money paid.</p>`;
  }
  const gap = capitalGap(c.data, c.file.place.id);
  if (gap === undefined) return "";
  return `<p class="cap gr-link">Capital budget data isn't on this site: ${escText(gap.text)}${gap.links.length === 0 ? "" : ` ${seeIt(gap).replace(/^<p>|<\/p>$/g, "")}`}</p>`;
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
        dataRow(
          `${escText(shortLabel(period))}${period.planned ? `<span class="st-sub">Planned</span>` : ""}`,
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
          : `<p class="cap">Largest in ${escText(lead.period.label)}: ${projects.map((x) => `${escText(x.name)} (${esc(money(x.amount))})`).join("; ")}.</p>`;
      const table = dataTable({
        caption: `${d.name} by period`,
        heads: heads(d, "Period"),
        rows: lines,
        className: "gr-table",
      });
      return `<p class="cap">${escText(d.name)}, as ${escText(a.names.map((n) => `“${n}”`).join(" and "))}. ${escText(d.amountDefinition)}</p>${table}${list}`;
    })
    .join("");
  return card({
    id: "capital",
    title: "Capital",
    cap: `${escText(NOT_PAYMENTS)} <a href="${escText(capitalHref(c))}">Every ${c.file.place.kind === "city" ? "department" : "agency"}'s capital lines</a>.`,
    body,
  });
}
