// /<place>/audit-findings/: every finding of a place's two latest single audits, grouped by
// federal program. Each finding shows its reference number, its type and flags, a short summary cut
// from the auditor's own description (labeled so, and "(shortened)" when cut), the auditor's text and
// a link to the FAC report. A finding the script could not summarize shows only the auditor's text.
// Filtering by type works without JavaScript: the filter links are anchors, and CSS reads
// :target (findings.css). Long audits fold into one row per program, with counts.
import type { Audit, Finding, PlaceFindings } from "../../schema/findings.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { page } from "../ui/components/frame.ts";
import { card, pageHead, stack } from "../ui/components/kit.ts";
import { linkList, section } from "../ui/components/layout.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { date, money } from "../ui/format.ts";
import { cx, esc, stableId } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { popover } from "../ui/popover.ts";
import { placeLabel, type SiteData } from "./data.ts";
import {
  auditStats,
  coverageNotes,
  NATIONAL_PATH,
  overdueNote,
  reportLink,
  termsFor,
} from "./findings-card.ts";
import {
  auditDetail,
  auditPeriod,
  auditSentence,
  byProgram,
  FILTERS,
  findingsPath,
  findingTags,
  partOfGovernment,
  plural,
  programNames,
  whose,
  type ProgramGroup,
} from "./findings-words.ts";
import { capitalFirst, inSentence, possessiveName } from "./names.ts";
import { placeScopes, placeTabs } from "./tabs.ts";
import { NBSP } from "../ui/format.ts";
import { FINDINGS_CSS_PATH } from "./findings-parts.ts";
import { sourceChip } from "./receipts.ts";
import { REPO_URL } from "../repo.ts";
import { transparencyOf } from "./transparency-data.ts";
import { goDeeper } from "../ui/components/go-deeper.ts";
import { deepLinkFor } from "./deep-links.ts";
import { depthBlocks, depthJump } from "./findings-depth.ts";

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
  // A finding about several programs says so, since its group is named for one (or a cluster).
  const several =
    f.programCount > 1
      ? `<p class="af-programs">This finding covers ${esc(plural(f.programCount, "program", "programs"))}.</p>`
      : "";
  return `<li class="${itemClasses(f)}">
<div class="af-item-head"><span class="af-ref">${esc(f.referenceNumber)}</span>${reqs}<a class="af-receipt" href="${esc(audit.reportUrl)}">FAC report<span class="sr">: finding ${esc(f.referenceNumber)} at the Federal Audit Clearinghouse</span>${icon("external")}</a></div>
<ul class="af-tags" aria-label="Type">${tags}</ul>${several}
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

function auditSection(
  data: SiteData,
  place: PlaceFile,
  file: PlaceFindings,
  audit: Audit,
  names: ReadonlyMap<string, string>,
): string {
  const period = auditPeriod(audit);
  const t = termsFor(`af-${audit.reportId}`);
  // FAC may serve only a revised filing; then the date it shows isn't when the audit was first
  // filed (review states-a, Alaska's fiscal 2024 audit).
  const refiled = refiledVersion(data, place, audit);
  const accepted =
    refiled === undefined
      ? `the Clearinghouse accepted it on ${date(audit.accepted)}`
      : `the Clearinghouse has only its revised version, refiled on ${date(audit.accepted)}; when the first version was filed isn't public`;
  const facts = `${period.months}. The audit covered ${money(audit.totalFederalExpended, { words: true })} of federal spending, and ${accepted}.`;
  const detail = auditDetail(audit, t);
  const receipts = `<div class="row">${reportLink(audit, "Audit report")}<a class="chip" href="${esc(audit.pdfUrl)}">${icon("source")}<span>Full report (PDF)</span><span class="sr">, ${esc(period.short)}</span></a></div>`;
  const groups = byProgram(audit.findings, names);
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

/** The FAC version number when the Clearinghouse serves only a revised filing of this audit. */
function refiledVersion(data: SiteData, place: PlaceFile, audit: Audit): number | undefined {
  const t = transparencyOf(data);
  const entry = t?.fac.entries.find(
    (e) => e.url.endsWith(audit.reportId) && e.resubmissionVersion !== undefined,
  );
  return place.place.kind === "federal" ? undefined : entry?.resubmissionVersion;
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
      : partOfGovernment(file, latest)
        ? `Every ${t("finding", "finding")} in the ${audits} below, grouped by program, each with a link to the auditor's report.`
        : `Every ${t("finding", "finding")} in ${whose(file)} ${audits} of its federal programs, grouped by program, each with a link to the auditor's report.`;
  // A place's name never breaks across lines in the title ("El / Paso's").
  const name = possessiveName(place.place.name)
    .replace(/ /g, NBSP)
    .replace(/^the\u00a0/, "the ");
  // The answer on the first screen, before the filters and the long list (reviews states-c 30,
  // cities-a P17, cities-b): "26 findings in fiscal 2025, 9 of them material weaknesses; …".
  const counts = file.audits
    .map((a) => {
      const c = a.counts;
      const mw =
        c.findings === 0 || c.materialWeaknesses === 0
          ? ""
          : c.materialWeaknesses === c.findings
            ? `, all ${c.findings === 1 ? "a material weakness" : "material weaknesses"}`
            : `, ${c.materialWeaknesses.toLocaleString("en-US")} of them ${c.materialWeaknesses === 1 ? "a material weakness" : "material weaknesses"}`;
      return `${c.findings === 0 ? "no findings" : plural(c.findings, "finding", "findings")} in ${auditPeriod(a).short}${mw}`;
    })
    .join("; ");
  const answer = counts === "" ? "" : `<p class="af-answer">${esc(capital(counts))}.</p>`;
  return `<header class="intro"><p class="answer-context">${esc(placeLabel(data, place))} · What auditors found</p><h1 class="intro-title">What auditors found in ${esc(name)} federal programs</h1>${answer}<p class="intro-lede">${lede}</p>${latest === undefined ? "" : `${overdueNote(data, place)}${noteBlock(file)}`}${depthJump(data, place)}</header>`;
}

function about(data: SiteData, file: PlaceFindings): string {
  const chipId = file.sourceIds.find((id) => id.includes("fac-findings-p")) ?? file.sourceIds[0];
  const chip =
    chipId === undefined ? "" : sourceChip(data, chipId, `Findings for ${inSentence(file.name)}`);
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
          label: `${capitalFirst(possessiveName(place.place.name))} revenue, spending and debt`,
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
  const names = programNames(file.audits);
  const audits = file.audits.map((a) => auditSection(data, place, file, a, names)).join("\n");
  // The findings come first, so the first screen answers what auditors found; what a single
  // audit covers follows them (reviews states-c 30, cities-a P17).
  const deep = deepLinkFor(place.place.id);
  const deeper =
    deep?.findings === undefined
      ? ""
      : goDeeper({ name: deep.name, href: deep.href, line: deep.findings, level: 2 });
  const body = `${intro(data, place, file)}
<div class="af-list" id="findings">
${filters(file)}
${audits}
</div>
${depthBlocks(data, place)}
${about(data, file)}
${deeper}
${more(place)}`;
  const label = placeLabel(data, place);
  return page({
    tabs: auditsTabs(data, place),
    title: `${label}: what auditors found`,
    description: `Every finding in the latest single audits of ${possessiveName(label)} federal programs, grouped by program, each with a short summary from the auditor's description and a link to the auditor's report.`,
    body,
    current: "places",
    cssHref: FINDINGS_CSS_PATH,
    stamp:
      latest === undefined
        ? undefined
        : dataStamp({ through: auditPeriod(latest).short, updated: data.updated }),
  });
}

/** The place's tab bar, with Audits current (redesign §4.1). */
function auditsTabs(data: SiteData, place: PlaceFile): string {
  const [scope] = placeScopes(place);
  return scope === undefined ? "" : placeTabs(data, place, scope, "audits");
}

/**
 * A place with a findings file but no single audit in it (New Mexico) keeps its Audits tab: that
 * no audit is on file is a finding in itself, said in the file's own words.
 */
function renderNoAudit(data: SiteData, place: PlaceFile, file: PlaceFindings): string {
  const label = placeLabel(data, place);
  const body = `${pageHead({ title: "What auditors found", sub: esc(`${label}: federal single audits.`) })}
${stack(card({ id: "findings", title: "No single audit on file", body: `<p class="af-sentence">${esc(file.note ?? "The Federal Audit Clearinghouse has no single audit for this government in these years.")}</p>${overdueNote(data, place)}` }), depthBlocks(data, place), more(place))}`;
  return page({
    tabs: auditsTabs(data, place),
    title: `${label}: what auditors found`,
    description: `What the Federal Audit Clearinghouse holds for ${possessiveName(label)} federal single audits.`,
    body,
    current: "places",
    cssHref: FINDINGS_CSS_PATH,
  });
}

/** One findings page per place with a findings file. */
export function findingsPages(data: SiteData): { path: string; html: string }[] {
  return data.places.flatMap((place) => {
    const file = data.findings.byPlace.get(place.place.id);
    if (file === undefined || place.place.kind === "federal") return [];
    return [
      {
        path: findingsPath(place.place.slug),
        html:
          file.audits.length === 0
            ? renderNoAudit(data, place, file)
            : renderFindingsPlace(data, place, file),
      },
    ];
  });
}
