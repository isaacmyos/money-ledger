// Builds "What auditors found": data/findings/<placeId>.json for each state, DC and city, the
// national roll-up data/findings/summary.json, and data/sources/findings.json.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/run.ts [--offline]
// Every FAC read is cached (see fac-api.ts); with the cache present this makes no requests.
// Summaries come from pipeline/findings/summaries.json (cut from the auditor's condition
// statement by resummarize.ts), and the build fails if any finding lacks one. The "could not be
// summarized" notices become summaryBy "none" with a null summary.
import { mkdirSync } from "node:fs";
import { join, basename } from "node:path";
import type { Source } from "../../schema/types.ts";
import {
  type Audit,
  type AuditCounts,
  type Finding,
  type FindingsSummary,
  type PlaceFindings,
  validateFindingsSummary,
  validatePlaceFindings,
} from "../../schema/findings.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readSummaries } from "./summaries.ts";
import { isUnsummarized } from "./condition.ts";
import { redactedExcerpt } from "./extract.ts";
import { writeRedactions, type RedactionEntry } from "./redact.ts";
import { personNames } from "./resummarize.ts";
import { ROOT, readFindingsManifest } from "./fac-api.ts";
import { fetchAll, type FacData } from "./fetch.ts";
import { joinAudits, type JoinedAudit, type JoinedFinding } from "./join.ts";
import { agencyLabel, programLabel, requirementNames } from "./labels.ts";
import { placeAudits } from "./places.ts";
import { entryOf, firstOf, must } from "../../shared/must.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const OUT_DIR = join(ROOT, "data/findings");
const SOURCES = join(ROOT, "data/sources/findings.json");
// FAC's public pages, as links for readers only: app.fac.gov's robots.txt disallows crawling, so
// nothing here fetches them (the data comes from api.fac.gov).
const FAC = "https://app.fac.gov/dissemination";

function sourcesFromManifest(): Source[] {
  // The spot-check reads verify the dataset; they are not inputs to it.
  const inputs = readFindingsManifest().entries.filter((e) => !e.path.includes("spotcheck"));
  return inputs.map((e) => ({
    id: `findings-fac-${basename(e.path, ".json")}`,
    name: "Federal Audit Clearinghouse, single audit data (api.fac.gov)",
    // A keyed API call is no receipt a reader can open, so the source links FAC's public search;
    // the exact request URL and its sha256 are in data/raw-manifests/findings.json.
    dataset: `${e.label}, audit years 2023-2025: ${e.url.split("?")[0]}, request and sha256 in data/raw-manifests/findings.json`,
    url: "https://app.fac.gov/dissemination/search/",
    coversYear: 2025,
    retrieved: e.retrieved,
    sha256: e.sha256,
    terms: "Public domain (US government work)",
  }));
}

/** Excerpt redactions made while writing the files, for pipeline/findings/redactions.json. */
const excerptRedactions: RedactionEntry[] = [];

function toFinding(f: JoinedFinding, summary: string | undefined, names: string[]): Finding {
  if (!summary) throw new Error(`${f.key}: no summary; run batches.ts write, summarize, import`);
  if (f.text === null) throw new Error(`${f.key}: no finding text`);
  return {
    referenceNumber: f.referenceNumber,
    program: programLabel(f.programs, f.clusters),
    agency: agencyLabel(f.programs),
    programs: f.programs.slice(0, 10),
    programCount: f.programs.length,
    complianceRequirements: requirementNames(f.complianceRequirements),
    types: {
      materialWeakness: f.materialWeakness,
      significantDeficiency: f.significantDeficiency,
      questionedCosts: f.questionedCosts,
      repeatFinding: f.repeat,
      modifiedOpinion: f.modifiedOpinion,
      otherMatters: f.otherMatters,
      otherFindings: f.otherFindings,
    },
    priorReferenceNumbers: f.priorReferenceNumbers,
    // The extractive method's "could not be summarized" notice is no summary at all.
    summary: isUnsummarized(summary) ? null : summary,
    summaryBy: isUnsummarized(summary) ? "none" : "excerpt",
    excerpt: shownExcerpt(f, names),
  };
}

const monthYear = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** Months an audit covers, from its fiscal-year start and end dates. */
const monthsCovered = (a: Audit): number => {
  const [s, e] = [new Date(a.fiscalYearStart), new Date(a.fiscalYearEnd)];
  return Math.round((e.getTime() - s.getTime()) / (30.44 * 24 * 3600 * 1000));
};

/**
 * A note for a place whose audits cover more than one fiscal year (Montana audits two years at
 * once), so its counts are not read as one year's.
 */
export function periodNote(name: string, audits: Audit[]): string | null {
  const long = audits.filter((a) => monthsCovered(a) > 13);
  if (long.length === 0) return null;
  const months = monthsCovered(firstOf(long));
  // One name per audit, the one its heading uses ("fiscal 2024 and 2025"), and the page's month
  // style; the counts are already in the sentence above the note (QA states-b, Montana rows).
  const covers = long
    .map((a) => {
      const first =
        Number(a.fiscalYearStart.slice(0, 4)) + (a.fiscalYearStart.slice(5) > "01-01" ? 1 : 0);
      return `the fiscal ${first} and ${a.auditYear} audit covers ${monthYear(a.fiscalYearStart)} to ${monthYear(a.fiscalYearEnd)}`;
    })
    .join(", and ");
  return `${name}'s single audit${long.length > 1 ? "s each cover" : " covers"} two fiscal years: ${covers}. These counts are for ${months} months, so they aren't comparable with one-year audits.`;
}

export function countsOf(findings: Finding[]): AuditCounts {
  const n = (p: (f: Finding) => boolean): number => findings.filter(p).length;
  const qc = n((f) => f.types.questionedCosts);
  return {
    findings: findings.length,
    materialWeaknesses: n((f) => f.types.materialWeakness),
    significantDeficiencies: n((f) => f.types.significantDeficiency),
    repeatFindings: n((f) => f.types.repeatFinding),
    questionedCosts: qc > 0,
    findingsWithQuestionedCosts: qc,
    modifiedOpinions: n((f) => f.types.modifiedOpinion),
  };
}

function shownExcerpt(f: JoinedFinding, names: string[]): string {
  const r = redactedExcerpt(must(f.text, "f.text"), names);
  excerptRedactions.push(...r.hits.map((h) => ({ key: f.key, ...h })));
  return r.text;
}

function toAudit(a: JoinedAudit, summaries: Record<string, string>, names: string[]): Audit {
  const findings = a.findings.map((f) => toFinding(f, summaries[f.key], names));
  return {
    reportId: a.reportId,
    auditee: a.auditeeName,
    auditYear: a.auditYear,
    fiscalYearStart: a.fyStart,
    fiscalYearEnd: a.fyEnd,
    auditorSigned: a.auditorSigned,
    accepted: a.accepted,
    reportUrl: `${FAC}/summary/${a.reportId}`,
    pdfUrl: `${FAC}/report/pdf/${a.reportId}`,
    totalFederalExpended: a.totalFederalExpended,
    counts: countsOf(findings),
    findings,
  };
}

async function main(): Promise<void> {
  const offline = process.argv.includes("--offline");
  const places = placeAudits();
  const data = (await fetchAll(offline)) as FacData;
  const joined = joinAudits(
    data,
    places.flatMap((p) => p.reportIds),
  );
  const summaries = readSummaries();
  const general = new Map(data.general.map((g) => [g.report_id, g]));
  const sources = sourcesFromManifest();
  const sourceIds = sources.map((s) => s.id);

  mkdirSync(OUT_DIR, { recursive: true });
  const rows: FindingsSummary["places"] = [];
  for (const p of places) {
    const audits = p.reportIds.map((id) =>
      toAudit(entryOf(joined, id), summaries, personNames(entryOf(general, id))),
    );
    const file: PlaceFindings = validatePlaceFindings(
      {
        schemaVersion: 1,
        placeId: p.placeId,
        placeKind: p.kind,
        name: p.name,
        state: p.state,
        sourceIds,
        note: p.missingNote ?? p.scopeNote?.(audits) ?? periodNote(p.name, audits),
        audits,
      },
      p.placeId,
    );
    await writeJsonIfChanged(join(OUT_DIR, `${p.placeId}.json`), file);
    const brief = (a: Audit | undefined): FindingsSummary["places"][number]["latest"] =>
      a
        ? {
            reportId: a.reportId,
            auditYear: a.auditYear,
            fiscalYearEnd: a.fiscalYearEnd,
            reportUrl: a.reportUrl,
            totalFederalExpended: a.totalFederalExpended,
            counts: a.counts,
          }
        : null;
    rows.push({
      placeId: p.placeId,
      placeKind: p.kind,
      name: p.name,
      state: p.state,
      latest: brief(audits[0]),
      previous: brief(audits[1]),
    });
  }

  const latest = rows.flatMap((r) => (r.latest ? [r.latest] : []));
  const sum = (f: (c: AuditCounts) => number): number =>
    latest.reduce((n, a) => n + f(a.counts), 0);
  const summary = validateFindingsSummary({
    schemaVersion: 1,
    note: "Counts from each place's two latest single audits in the Federal Audit Clearinghouse (audit years 2023-2025). A finding is counted once even when FAC lists it under several awards; a type flag counts when any of its award lines carries it. Totals add up the latest audit of each place only.",
    sourceIds,
    totals: {
      places: rows.length,
      placesWithAudits: latest.length,
      audits: rows.reduce((n, r) => n + (r.latest ? 1 : 0) + (r.previous ? 1 : 0), 0),
      latestAudits: {
        findings: sum((c) => c.findings),
        materialWeaknesses: sum((c) => c.materialWeaknesses),
        significantDeficiencies: sum((c) => c.significantDeficiencies),
        repeatFindings: sum((c) => c.repeatFindings),
        questionedCosts: latest.some((a) => a.counts.questionedCosts),
        findingsWithQuestionedCosts: sum((c) => c.findingsWithQuestionedCosts),
        modifiedOpinions: sum((c) => c.modifiedOpinions),
        totalFederalExpended: latest.reduce((n, a) => n + a.totalFederalExpended, 0),
      },
    },
    places: rows,
  });
  await writeJsonIfChanged(join(OUT_DIR, "summary.json"), summary);
  await writeJsonIfChanged(SOURCES, stampReceipts(sources, SOURCES));
  await writeRedactions({ excerpts: excerptRedactions });
  const t = summary.totals.latestAudits;
  console.log(
    `wrote ${rows.length} places; latest audits: ${t.findings} findings, ${t.materialWeaknesses} material weaknesses`,
  );
}

await main();
