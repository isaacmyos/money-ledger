// "What auditors found" on a state or city page: one sentence from the latest single audit, three
// small counts, what the audit does and doesn't cover, and the way to every finding. Layer 1 of
// "Closer look". Counts come straight from data/findings; nothing here is computed.
import type { Audit, PlaceFindings } from "../../schema/findings.ts";
import type { PlaceFile, Scope } from "../../schema/types.ts";
import { figure } from "../ui/figure.ts";
import { glossaryTerm } from "../ui/components/glossary.ts";
import { columns, linkList, section } from "../ui/components/layout.ts";
import { show } from "../ui/format.ts";
import { esc, stableId } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import type { SiteData } from "./data.ts";
import {
  auditDetail,
  auditPeriod,
  auditSentence,
  findingsPath,
  type TermWriter,
} from "./findings-words.ts";
import { GLOSSARY } from "./labels.ts";

export const NATIONAL_PATH = "audit-findings";

const COVERS_TITLE = `<h3 class="block-title af-covers-title">What a single audit covers</h3>`;

/**
 * Glossary terms in findings sentences. Each gets an id of its own, so a term the page already
 * defines elsewhere (the city's single-audit line) never repeats an id.
 */
export function termsFor(scope: string): TermWriter {
  return (key, words) => {
    const entry = GLOSSARY[key];
    if (entry === undefined) return esc(words);
    return glossaryTerm({
      term: words,
      definition: entry.definition,
      href: `/glossary/#${key}`,
      id: stableId("term", scope, key, words),
    });
  };
}

/** Three counts at most, each the latest audit's own figure. */
export function auditStats(audit: Audit, context: string): string {
  const c = audit.counts;
  const stat = (label: string, n: number) =>
    `<div class="stat"><p class="stat-label">${esc(label)}</p>${figure({
      display: show({ kind: "value", amount: n }, "count"),
      label: `${label}, ${context}`,
      size: "medium",
    })}</div>`;
  return `<div class="stats af-stats">${stat("Findings", c.findings)}${stat("Material weaknesses", c.materialWeaknesses)}${stat("Repeat findings", c.repeatFindings)}</div>`;
}

/** The audit report at the Federal Audit Clearinghouse, as a chip-shaped link. */
export function reportLink(audit: Audit, words = "Audit report"): string {
  return `<a class="chip" href="${esc(audit.reportUrl)}">${icon("source")}<span>${esc(words)}</span><span class="sr">, ${esc(auditPeriod(audit).short)}, at the Federal Audit Clearinghouse</span></a>`;
}

/** What a single audit covers and what it doesn't, in three short lines. */
export function coverageNotes(extra = ""): string {
  return `<ul class="notes">
<li>Federal programs only: the audit tests how federal grants were handled, not the rest of the budget.</li>
<li>Auditors test the largest and riskier programs, and samples within them, so this isn't a full count of problems.</li>
<li>Findings are the auditor's statements. The government's responses are in the report.</li>${extra}
</ul>`;
}

function noAudit(file: PlaceFindings): string {
  return `<p class="af-sentence">${esc(file.note ?? "The Federal Audit Clearinghouse has no single audit for this government in these years.")}</p>`;
}

export function findingsSection(data: SiteData, place: PlaceFile, scope: Scope): string {
  const file = data.findings.byPlace.get(place.place.id);
  if (file === undefined) return "";
  const latest = file.audits[0];
  const t = termsFor("af");
  const localNote =
    scope === "state_and_local" && place.place.id !== "11"
      ? "<li>This is the state government's audit. Cities, counties and school districts file their own.</li>"
      : "";
  const any = file.audits.some((a) => a.counts.findings > 0);
  const links = linkList({
    items: [
      ...(latest === undefined
        ? []
        : [
            {
              label: any
                ? "Every finding, program by program"
                : file.audits.length === 1
                  ? "The audit, with its report"
                  : "Both audits, with their reports",
              href: `/${findingsPath(place.place.slug)}/`,
            },
          ]),
      { label: "Every state and city", href: `/${NATIONAL_PATH}/` },
    ],
    label: "More on what auditors found",
  });
  if (latest === undefined)
    return section({
      id: "audit-findings",
      title: "What auditors found",
      body: columns(
        noAudit(file),
        `<div class="block">${COVERS_TITLE}${coverageNotes(localNote)}${links}</div>`,
      ),
    });
  const period = auditPeriod(latest);
  const detail = auditDetail(latest, t);
  const card = `<div class="card af-card">
<p class="af-sentence">${auditSentence(file, latest, t)}</p>
${file.note === null ? "" : `<p class="block-note af-note">${icon("info", "icon")}<span>${esc(file.note)}</span></p>`}
${latest.counts.findings === 0 ? "" : auditStats(latest, `${period.short} single audit`)}
${detail === "" ? "" : `<p class="af-detail">${detail}</p>`}
<footer class="card-foot">${reportLink(latest)}</footer>
</div>`;
  return section({
    id: "audit-findings",
    title: "What auditors found",
    body: columns(
      card,
      `<div class="block">${COVERS_TITLE}${coverageNotes(localNote)}${links}</div>`,
    ),
  });
}
