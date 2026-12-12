// /<place>/audit-findings/: every finding of a place's two latest single audits, grouped by
// federal program. Each finding shows its reference number, its type and flags, a short summary cut
// from the auditor's own description (labeled so, and "(shortened)" when cut), the auditor's text and
// a link to the FAC report. A finding the script could not summarize shows only the auditor's text.
// Filtering by type works without JavaScript: the filter links are anchors, and CSS reads
// :target (findings.css). Long audits fold into one row per program, with counts.
import type { Audit, Finding, PlaceFindings } from "../../schema/findings.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { page } from "../ui/components/frame.ts";
import { linkList, section } from "../ui/components/layout.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { date, money } from "../ui/format.ts";
import { cx, esc, stableId } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { popover } from "../ui/popover.ts";
import { placeLabel, type SiteData } from "./data.ts";
import { auditStats, coverageNotes, NATIONAL_PATH, reportLink, termsFor } from "./findings-card.ts";
import {
  auditDetail,
  auditPeriod,
  auditSentence,
  byProgram,
  FILTERS,
  findingsPath,
  findingTags,
  plural,
  whose,
  type ProgramGroup,
} from "./findings-words.ts";
import { FINDINGS_CSS_PATH } from "./findings-parts.ts";
import { sourceChip } from "./receipts.ts";
import { REPO_URL } from "../repo.ts";

/** Audits with more findings than this fold into one row per program. */
export const OPEN_UP_TO = 12;

/** The words every summary carries. Tests check each summary has them. */
export const SUMMARY_LABEL = "From the auditor's description";
/** Added after the label when the summary ends in "…". */
export const SHORTENED = "(shortened)";

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function itemClasses(f: Finding): string {
  return cx("af-item", ...FILTERS.map((x) => x.has(f) && `is-${x.cls}`));
}

function auditorText(audit: Audit, f: Finding, popId: string): string {
  const body = `<span class="pop-label">Finding ${esc(f.referenceNumber)} · ${esc(f.program)}</span>
<span class="pop-title">The auditor's text</span>
<span class="pop-text af-quote">${esc(f.excerpt)}</span>
<span class="pop-text">The opening of the finding as the auditor filed it. The full finding, with the government's response, is in the report.</span>
<a class="pop-link" href="${esc(audit.pdfUrl)}">Open the full report (PDF)${icon("external")}</a>`;
  return popover({
    id: popId,
    label: `Auditor's text for finding ${f.referenceNumber}`,
    body,
    kind: "receipt",
  });
}

function item(audit: Audit, f: Finding): string {
  const popId = stableId("text", audit.reportId, f.referenceNumber);
  const tags = findingTags(f)
    .map(
      (t) =>
        `<li class="${cx("af-tag", t.kind === "flag" && "af-tag--flag")}">${t.glossary === undefined ? esc(t.label) : `<a href="/glossary/#${esc(t.glossary)}">${esc(t.label)}</a>`}</li>`,
    )
    .join("");
  const reqs =
    f.complianceRequirements.length === 0
      ? ""
      : `<span class="af-req">${esc(f.complianceRequirements.join(" · "))}</span>`;
  return `<li class="${itemClasses(f)}">
<div class="af-item-head"><span class="af-ref">${esc(f.referenceNumber)}</span>${reqs}<a class="af-receipt" href="${esc(audit.reportUrl)}">FAC report<span class="sr">: finding ${esc(f.referenceNumber)} at the Federal Audit Clearinghouse</span>${icon("external")}</a></div>
<ul class="af-tags" aria-label="Type">${tags}</ul>
${f.summary === null ? "" : `<p class="af-summary">${esc(f.summary)}</p>`}
<p class="af-source">${f.summary === null ? "" : `<span class="af-origin">${SUMMARY_LABEL}${f.summary.endsWith("…") ? ` ${SHORTENED}` : ""}</span><span class="af-dot" aria-hidden="true">·</span>`}<button type="button" class="af-text-btn" popovertarget="${esc(popId)}">Read the auditor's text</button>${auditorText(audit, f, popId)}</p>
</li>`;
}

function groupCounts(g: ProgramGroup): string {
  const all = `<span class="af-n af-n--all">${esc(plural(g.findings.length, "finding", "findings"))}</span>`;
  const byType = FILTERS.map((x) => {
    const n = g.findings.filter(x.has).length;
    return n === 0
      ? ""
      : `<span class="af-n af-n--${x.cls}">${esc(plural(n, x.one, x.many))}</span>`;
  }).join("");
  return `${all}${byType}`;
}

function group(audit: Audit, g: ProgramGroup, open: boolean): string {
  const agency =
    g.agency === g.program ? "" : `<span class="af-group-agency">${esc(g.agency)}</span>`;
  return `<details class="af-group"${open ? " open" : ""}>
<summary class="af-group-head"><span class="af-group-title"><span class="af-group-name">${esc(g.program)}</span>${agency}</span><span class="af-group-count">${groupCounts(g)}</span>${icon("chevron", "icon af-chevron")}</summary>
<ol class="af-items">${g.findings.map((f) => item(audit, f)).join("")}</ol>
</details>`;
}

function auditSection(data: SiteData, place: PlaceFile, file: PlaceFindings, audit: Audit): string {
  const period = auditPeriod(audit);
  const t = termsFor(`af-${audit.reportId}`);
  const facts = `${period.months}. The audit covered ${money(audit.totalFederalExpended, { words: true })} of federal spending, and the Clearinghouse accepted it on ${date(audit.accepted)}.`;
  const detail = auditDetail(audit, t);
  const receipts = `<div class="row">${reportLink(audit, "Audit report")}<a class="chip" href="${esc(audit.pdfUrl)}">${icon("source")}<span>Full report (PDF)</span><span class="sr">, ${esc(period.short)}</span></a></div>`;
  const groups = byProgram(audit.findings);
  const open = audit.counts.findings <= OPEN_UP_TO;
  const none = FILTERS.map(
    (x) => `<p class="af-none af-none--${x.cls}">No ${esc(x.many)} in this audit.</p>`,
  ).join("");
  const list =
    groups.length === 0
      ? ""
      : `<div class="af-groups">${groups.map((g) => group(audit, g, open)).join("")}</div>${none}`;
  return `<section class="section af-audit" id="audit-${audit.auditYear}" aria-labelledby="audit-${audit.auditYear}-title">
<header class="section-head"><h2 class="section-title" id="audit-${audit.auditYear}-title">${esc(capital(period.short))} audit</h2><p class="section-intro">${esc(facts)}</p></header>
<div class="af-summary-block"><p class="af-sentence">${auditSentence(file, audit, t)}</p>${audit.counts.findings === 0 ? "" : auditStats(audit, `${period.short} single audit`)}${detail === "" ? "" : `<p class="af-detail">${detail}</p>`}${receipts}</div>
${list}
</section>`;
}

function filters(file: PlaceFindings): string {
  const all = file.audits.flatMap((a) => a.findings);
  const present = FILTERS.filter((x) => all.some(x.has));
  // A short list is read whole; filters help only once programs fold.
  if (all.length <= OPEN_UP_TO || present.length === 0) return "";
  const links = [
    `<li><a class="af-f af-f--all" href="#findings">All</a></li>`,
    ...present.map(
      (x) => `<li><a class="af-f af-f--${x.cls}" href="#${x.id}">${esc(capital(x.many))}</a></li>`,
    ),
  ].join("");
  const targets = present.map((x) => `<span class="af-target" id="${x.id}"></span>`).join("");
  return `${targets}<nav class="af-filter" aria-label="Show findings by type"><p class="af-filter-label">Show</p><ul class="af-filter-list">${links}</ul></nav>`;
}

/** A findings file's own note (Montana's two-year audits), whenever it has one. */
export function noteBlock(file: PlaceFindings): string {
  return file.note === null
    ? ""
    : `<p class="block-note af-note">${icon("info", "icon")}<span>${esc(file.note)}</span></p>`;
}

function intro(data: SiteData, place: PlaceFile, file: PlaceFindings): string {
  const latest = file.audits[0];
  const t = termsFor("af-lede");
  const one = file.audits.length === 1;
  const audits = `${one ? "latest" : "two latest"} ${t("single-audit", one ? "single audit" : "single audits")}`;
  const lede =
    latest === undefined
      ? esc(
          file.note ??
            "The Federal Audit Clearinghouse has no single audit for this government in these years.",
        )
      : `Every ${t("finding", "finding")} in ${whose(file)} ${audits} of its federal programs, grouped by program, each with a link to the auditor's report.`;
  return `<header class="intro"><p class="answer-context">${esc(placeLabel(data, place))} · What auditors found</p><h1 class="intro-title">What auditors found in ${esc(place.place.name)}'s federal programs</h1><p class="intro-lede">${lede}</p>${latest === undefined ? "" : noteBlock(file)}</header>`;
}

function about(data: SiteData, file: PlaceFindings): string {
  const chipId = file.sourceIds.find((id) => id.includes("fac-findings-p")) ?? file.sourceIds[0];
  const chip = chipId === undefined ? "" : sourceChip(data, chipId, `Findings for ${file.name}`);
  return `<div class="af-about">
<h2 class="block-title">What this covers</h2>
${coverageNotes()}
<p class="af-about-origin">Each finding's summary is cut from the auditor's own description of it, in at most 35 words, and ends in "…" when it is shortened. Where the description could not be summarized reliably, only the auditor's text is shown. The auditor's words and the FAC report are one tap away, and the report is the record.</p>
${chip === "" ? "" : `<div class="row">${chip}</div>`}
</div>`;
}

function more(place: PlaceFile): string {
  return section({
    id: "more",
    title: "More",
    body: linkList({
      items: [
        {
          label: `${place.place.name}'s revenue, spending and debt`,
          href: `/${place.place.slug}/`,
        },
        { label: "What auditors found in every state and city", href: `/${NATIONAL_PATH}/` },
        {
          label: "How we gather the findings",
          href: `${REPO_URL}/blob/main/docs/findings-method.md`,
        },
      ],
      label: "More",
    }),
  });
}

export function renderFindingsPlace(data: SiteData, place: PlaceFile, file: PlaceFindings): string {
  const latest = file.audits[0];
  const audits = file.audits.map((a) => auditSection(data, place, file, a)).join("\n");
  const body = `${intro(data, place, file)}
${about(data, file)}
<div class="af-list" id="findings">
${filters(file)}
${audits}
</div>
${more(place)}`;
  const label = placeLabel(data, place);
  return page({
    title: `${label}: what auditors found`,
    description: `Every finding in the latest single audits of ${label}'s federal programs, grouped by program, each with a short summary from the auditor's description and a link to the auditor's report.`,
    body,
    current: "places",
    cssHref: FINDINGS_CSS_PATH,
    stamp:
      latest === undefined
        ? undefined
        : dataStamp({ through: auditPeriod(latest).short, updated: data.updated }),
  });
}

/** One findings page per place with a findings file. */
export function findingsPages(data: SiteData): { path: string; html: string }[] {
  return data.places.flatMap((place) => {
    const file = data.findings.byPlace.get(place.place.id);
    // A place with no audit in the data (New Mexico) has nothing to list; its note shows on its page.
    if (file === undefined || file.audits.length === 0 || place.place.kind === "federal") return [];
    return [{ path: findingsPath(place.place.slug), html: renderFindingsPlace(data, place, file) }];
  });
}
