// Two blocks on a place's Audits page (/<place>/audit-findings/), after its own audit: the single
// audits of the organizations it passed federal money to (its subrecipients), by audit year, with
// the largest that reported findings; and, for a state, its own auditor's latest reports where the
// office's list can be read (or why not). Side by side on a wide screen. Counts come straight from
// data/subrecipients/ and data/auditor-reports/; nothing here is computed but sums of what's shown.
import type { AuditorReportsFile } from "../../schema/auditor-reports.ts";
import type { SubrecipientsFile, SubrecipientYear } from "../../schema/subrecipients.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { OFFICES } from "../../pipeline/auditor-reports/offices.ts";
import { card, grid, jump } from "../ui/components/kit.ts";
import { money } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import type { SiteData } from "./data.ts";
import {
  auditorReportsOf,
  reportDateWords,
  subrecipientsOf,
  type AgencyDepth,
} from "./findings-depth-data.ts";
import { seeIt, WHY_TITLE } from "./gap-tabs.ts";
import { possessiveName } from "./names.ts";
import { chips, sourceChip } from "./receipts.ts";
import { REPO_URL } from "../repo.ts";

/** Reports listed on the Audits page; the office's own list has the rest. */
export const REPORTS_SHOWN = 8;

export const SUBRECIPIENTS_ID = "subrecipients";
export const AUDITOR_REPORTS_ID = "auditor-reports";

const n = (x: number): string => x.toLocaleString("en-US");

const ENTITY_WORDS: Record<string, string> = {
  local: "local government",
  "non-profit": "nonprofit",
  "higher-ed": "college or university",
  tribal: "tribal government",
  state: "state agency",
  unknown: "organization",
};

/** "the State of Minnesota" / "the City of Houston": who passed the money through. */
function passer(file: PlaceFile): string {
  if (file.place.id === "11") return "the District of Columbia's government";
  return file.place.kind === "state"
    ? `${file.place.name}'s state government`
    : `the city of ${file.place.name}`;
}

function yearRow(y: SubrecipientYear): string {
  const c = y.counts;
  if (y.subrecipients === 0)
    return `<tr><th scope="row">${y.auditYear}</th><td colspan="5">None matched (see the note below)</td></tr>`;
  const cell = (v: number): string => `<td class="st-num">${n(v)}</td>`;
  return `<tr><th scope="row">${y.auditYear}</th>${cell(y.subrecipients)}${cell(y.withFindings)}${cell(c.findings)}${cell(c.materialWeaknesses)}${cell(c.questionedCosts)}</tr>`;
}

function table(
  caption: string,
  heads: readonly string[],
  rows: readonly string[],
  cls = "",
): string {
  return `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="st-table af-table${cls}"><caption class="sr">${esc(caption)}</caption><thead><tr>${heads
    .map(
      (h, i) =>
        `<th scope="col"${i > 0 && !h.startsWith("~") ? ' class="st-num"' : ""}>${esc(h.replace(/^~/, ""))}</th>`,
    )
    .join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

function largest(file: PlaceFile, y: SubrecipientYear): string {
  if (y.largest.length === 0) return "";
  const rows = y.largest.map((s) => {
    const types = [
      s.counts.materialWeaknesses > 0
        ? `${n(s.counts.materialWeaknesses)} material weakness${s.counts.materialWeaknesses === 1 ? "" : "es"}`
        : null,
      s.counts.questionedCosts > 0 ? `${n(s.counts.questionedCosts)} with questioned costs` : null,
    ].filter((t) => t !== null);
    const where =
      file.place.kind === "state" && s.state !== null && s.state !== file.place.slug.toUpperCase()
        ? `, ${s.state}`
        : "";
    return `<tr><th scope="row"><a href="${esc(s.reportUrl)}">${esc(s.name)}<span class="sr">: its single audit at the Federal Audit Clearinghouse</span></a><span class="af-sub-kind">${esc(ENTITY_WORDS[s.entityType] ?? "organization")}${esc(where)}</span></th><td class="st-num">${esc(money(s.totalFederalExpended, { words: true }))}</td><td class="st-num">${n(s.counts.findings)}${types.length === 0 ? "" : `<span class="af-sub-kind">${esc(types.join(", "))}</span>`}</td></tr>`;
  });
  const more =
    y.notListed === 0
      ? ""
      : `<p class="cap">${n(y.notListed)} more with findings aren't listed: state governments, whose single audits cover all their federal spending, and any whose data the Clearinghouse doesn't publish.</p>`;
  return `<h3 class="block-title">Largest with findings, audit year ${y.auditYear}</h3>${table(
    `Subrecipients with findings, audit year ${y.auditYear}, largest federal spending first`,
    ["~Organization", "Federal spending in its audit", "Findings"],
    rows,
  )}${more}`;
}

/** The organizations a place passed federal money to and what their single audits found. */
export function subrecipientsCard(data: SiteData, file: PlaceFile, sub: SubrecipientsFile): string {
  const latest = sub.years[0]!;
  const who = passer(file);
  const head = table(
    `Subrecipients of ${who} by audit year`,
    [
      "~Audit year",
      "With a single audit",
      "With findings",
      "Findings",
      "Material weaknesses",
      "With questioned costs",
    ],
    sub.years.map(yearRow),
    " af-years",
  );
  const chipId =
    sub.sourceIds.find((id) => id.includes(`passthrough-${latest.auditYear}`)) ?? sub.sourceIds[0]!;
  const covers = `<p class="cap af-sub-covers">Only subrecipients big enough to need a single audit, and only federal money: smaller subrecipients, and state or city money given to the same organizations, aren't here.</p>`;
  const note = `<details class="af-sub-note"><summary>What this covers</summary><ul>
<li>Only organizations that spent enough federal money in a year to need a single audit: $750,000, or $1,000,000 for fiscal years that began on or after October 1, 2024. Smaller subrecipients file none and aren't here.</li>
<li>Only federal money ${esc(who)} passed through. State or city money given to the same organizations isn't in a single audit.</li>
<li>A subrecipient counts when its audit names ${esc(who)}, or one of its offices, as the source of an award, in a spelling the method accepts exactly or through a reviewed list. Names given only as initials aren't matched.</li>
<li>Findings count once each, and only in programs whose money came through ${esc(who)}. An audit year holds the subrecipients' fiscal years that ended in that year; the latest can still grow as late audits arrive.</li>
<li>Counts as of ${esc(reportDateWords(sub.retrieved))}. They show what auditors reported, not a score: larger programs get audited more deeply.</li>
</ul><p><a href="${REPO_URL}/blob/main/docs/findings-method.md#subrecipients">How the subrecipients are found</a></p></details>`;
  return card({
    id: SUBRECIPIENTS_ID,
    title: "Organizations it passed federal money to",
    cap: `Single audits of the nonprofits, local governments, colleges and others that spent federal awards passed through ${esc(who)}, from the Federal Audit Clearinghouse.`,
    body: `${head}${covers}${largest(file, latest)}${note}`,
    foot: chips(sourceChip(data, chipId, `Subrecipients of ${who}`)),
  });
}

/** The state auditor's latest reports, or why they aren't here. */
export function auditorReportsCard(data: SiteData, file: PlaceFile, r: AuditorReportsFile): string {
  const items = r.reports.slice(0, REPORTS_SHOWN).map((x) => {
    const meta = [
      reportDateWords(x.date),
      x.kind,
      x.agencies.length > 0 && !x.title.startsWith(x.agencies[0]!)
        ? x.agencies.slice(0, 2).join("; ")
        : null,
    ]
      .filter((t) => t !== null && t !== "")
      .join(" · ");
    return `<li><a href="${esc(x.url)}">${esc(x.title)}</a><span class="af-rep-meta">${esc(meta)}</span></li>`;
  });
  return card({
    id: AUDITOR_REPORTS_ID,
    title: `Reports from the ${r.office.replace(/^(The|the) /, "")}`,
    cap: `${esc(possessiveName(file.place.name))} own auditor's latest reports: audits and reviews of state programs beyond federal money. ${esc(r.covers)}`,
    body: `<ol class="af-reps">${items.join("")}</ol><p class="cap"><a href="${esc(r.listUrl)}">Every report, on the office's site</a>${icon("external")}</p>`,
    foot: chips(sourceChip(data, r.sourceIds[0]!, `${r.office}: report list`)),
  });
}

function noReportsCard(data: SiteData, file: PlaceFile): string {
  if (file.place.kind !== "state") return "";
  const office = OFFICES.find((o) => o.fips === file.place.id);
  if (office === undefined) return "";
  const gap = data.gaps?.get(`${file.place.id} auditor_reports`);
  const body =
    gap === undefined
      ? `<p>The ${esc(office.office)}'s report list hasn't been added here yet. Its reports are on <a href="${esc(office.url)}">its own site</a>.</p>`
      : `<p>${esc(gap.text)}</p>${seeIt(gap)}`;
  return card({
    id: AUDITOR_REPORTS_ID,
    title: WHY_TITLE.auditor_reports,
    body,
  });
}

/** Both blocks for a place, side by side when there are two. */
export function depthBlocks(data: SiteData, file: PlaceFile): string {
  const sub = subrecipientsOf(data, file.place.id);
  const reports = auditorReportsOf(data, file.place.id);
  const left = sub === null ? "" : subrecipientsCard(data, file, sub);
  const right =
    reports === null ? noReportsCard(data, file) : auditorReportsCard(data, file, reports);
  if (left === "" && right === "") return "";
  return `<div class="af-depth">${left !== "" && right !== "" ? grid(2, left, right) : left + right}</div>`;
}

/** On an agency's page: what came through it to subrecipients, and the reports that name it. */
export function agencyDepthCard(
  data: SiteData,
  file: PlaceFile,
  depth: AgencyDepth,
  unit: string,
): string {
  if (depth.passThrough.length === 0 && depth.reports.length === 0) return "";
  const audits = `/${file.place.slug}/audit-findings/`;
  const sub = subrecipientsOf(data, file.place.id);
  const passed =
    depth.passThrough.length === 0
      ? ""
      : `<h3 class="block-title">Organizations it passed federal money to</h3>${table(
          `Subrecipients' single audits naming this ${unit} as the source of an award`,
          ["~Audit year", "~Filed as", "With a single audit", "With findings", "Findings"],
          depth.passThrough.map(
            (p) =>
              `<tr><th scope="row">${p.auditYear}</th><td>${esc(p.name.name)}</td><td class="st-num">${n(p.name.subrecipients)}</td><td class="st-num">${n(p.name.withFindings)}</td><td class="st-num">${n(p.name.counts.findings)}</td></tr>`,
          ),
        )}<p class="cap">From the Federal Audit Clearinghouse: subrecipients whose audits name this ${esc(unit)} as the pass-through source. <a href="${esc(audits)}#${SUBRECIPIENTS_ID}">Every subrecipient</a>, on the Audits tab.</p>`;
  const reports =
    depth.reports.length === 0
      ? ""
      : `<h3 class="block-title">The state auditor's reports on it</h3><ul>${depth.reports
          .slice(0, REPORTS_SHOWN)
          .map(
            (r) =>
              `<li><p><a href="${esc(r.url)}">${esc(r.title)}</a></p><p class="cap">${esc([reportDateWords(r.date), r.kind].filter((t) => t !== null).join(" · "))}</p></li>`,
          )
          .join("")}</ul>`;
  const reportFile = auditorReportsOf(data, file.place.id);
  return card({
    id: "ag-depth",
    title: "Subrecipients and auditor's reports",
    body: `${passed}${reports}`,
    foot: chips(
      ...(sub === null || depth.passThrough.length === 0
        ? []
        : [sourceChip(data, sub.sourceIds[0]!, "Subrecipients' single audits")]),
      ...(reportFile === null || depth.reports.length === 0
        ? []
        : [sourceChip(data, reportFile.sourceIds[0]!, `${reportFile.office}: report list`)]),
    ),
  });
}

/** Jump chips in the page's intro, to the blocks below the long list of findings. */
export function depthJump(data: SiteData, file: PlaceFile): string {
  const links: { label: string; href: string }[] = [];
  if (subrecipientsOf(data, file.place.id) !== null)
    links.push({ label: "Organizations it passed federal money to", href: `#${SUBRECIPIENTS_ID}` });
  const r = auditorReportsOf(data, file.place.id);
  if (r !== null)
    links.push({
      label: `The ${r.office.replace(/^(The|the) /, "")}'s reports`,
      href: `#${AUDITOR_REPORTS_ID}`,
    });
  return jump(links);
}

/** The per-place search index's rows for the two blocks: tab rows ("t") to their anchors. */
export function depthSearchRows(data: SiteData, file: PlaceFile): ["t", string, string, string][] {
  const base = `/${file.place.slug}/audit-findings/`;
  const rows: ["t", string, string, string][] = [];
  if (subrecipientsOf(data, file.place.id) !== null)
    rows.push([
      "t",
      "Subrecipients' single audits",
      "Audits tab, organizations it passed federal money to and their findings",
      `${base}#${SUBRECIPIENTS_ID}`,
    ]);
  const r = auditorReportsOf(data, file.place.id);
  if (r !== null)
    rows.push([
      "t",
      `${r.office} reports`,
      "Audits tab, the state auditor's latest reports",
      `${base}#${AUDITOR_REPORTS_ID}`,
    ]);
  return rows;
}
