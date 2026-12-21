// "What auditors found": the numbers on every page equal data/findings, every summary is labeled
// "From the auditor's description" and carries its source link, notes render, and the wording reads right in every case.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Audit, Finding, PlaceFindings } from "../../schema/findings.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { findingsSection } from "../../site/pages/findings-card.ts";
import { renderFindingsNational } from "../../site/pages/findings-national.ts";
import { findingsPages, SHORTENED, SUMMARY_LABEL } from "../../site/pages/findings-place.ts";
import {
  auditDetail,
  auditPeriod,
  auditSentence,
  byProgram,
  cleanProgram,
  clusterTitle,
  findingsPath,
  findingTags,
  programNames,
} from "../../site/pages/findings-words.ts";
import { GLOSSARY } from "../../site/pages/labels.ts";
import { renderPlace } from "../../site/pages/place.ts";
import { NBSP } from "../../site/ui/format.ts";
import { esc } from "../../site/ui/html.ts";
import { withPopovers } from "./popovers.ts";
import { capture, entryOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let detail: Map<string, string>;

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  detail = new Map(findingsPages(data).map((p) => [p.path, p.html]));
  // The whole site (about 1,300 pages since the redesign's tabs) renders here: give it time
  // on a busy runner.
}, 60_000);

const files = (): PlaceFindings[] => [...data.findings.byPlace.values()];
const placeOf = (id: string) => data.places.find((p) => p.place.id === id);

/** Visible text, without tags or the popovers behind terms and buttons. */
const text = (html: string): string =>
  html
    .replace(/<span class="pop [^"]*"[\s\S]*?<\/button><\/span>/g, "")
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replaceAll(NBSP, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.;])/g, "$1");

/** The three small counts, as rendered: { Findings: 25, ... }. */
function stats(html: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of html.matchAll(
    /<p class="stat-label">([^<]+)<\/p><span class="fig fig--medium">([\d,]+)<\/span>/g,
  ))
    out[m[1] as string] = Number((m[2] as string).replace(/,/g, ""));
  return out;
}

function expectedStats(a: Audit): Record<string, number> {
  return {
    Findings: a.counts.findings,
    "Material weaknesses": a.counts.materialWeaknesses,
    "Repeat findings": a.counts.repeatFindings,
  };
}

describe("the glossary", () => {
  it("defines every findings term the pages use", () => {
    for (const key of [
      "single-audit",
      "finding",
      "material-weakness",
      "significant-deficiency",
      "questioned-costs",
      "repeat-finding",
      "modified-opinion",
    ])
      expect(GLOSSARY[key], key).toBeDefined();
  });
});

describe("What auditors found on every state and city page", () => {
  // The redesign moves the findings into the Audits tab (§4.1): every page of the place links to
  // it from the tab bar, and the Overview's card gives the latest audit's count.
  it("covers every place with a findings file, on every page and scope", () => {
    for (const file of files()) {
      const place = placeOf(file.placeId);
      expect(place, file.placeId).toBeDefined();
      if (place === undefined) continue;
      const tab = `<li><a href="/${findingsPath(place.place.slug)}/">Audits</a></li>`;
      for (const page of renderPlace(data, place)) expect(page.html, page.path).toContain(tab);
      const overview = renderPlace(data, place)[0]?.html ?? "";
      const latest = file.audits[0];
      expect(text(overview), place.place.slug).toContain(
        latest === undefined
          ? "No audit on file"
          : `${latest.counts.findings} finding${latest.counts.findings === 1 ? "" : "s"}`,
      );
    }
  }, 60_000);

  it("shows the latest audit's own counts and links to every finding", () => {
    for (const file of files()) {
      const place = placeOf(file.placeId);
      if (place === undefined) continue;
      const html = findingsSection(data, place, "state_government");
      const latest = file.audits[0];
      if (latest === undefined) {
        expect(text(html)).toContain(file.note ?? "");
        continue;
      }
      if (latest.counts.findings > 0) expect(stats(html), file.name).toEqual(expectedStats(latest));
      else expect(text(html), file.name).toContain("the auditor reported no findings");
      expect(text(html)).toContain(text(auditSentence(file, latest)));
      expect(html).toContain(`href="${esc(latest.reportUrl)}"`);
      expect(html).toContain(`href="/${findingsPath(place.place.slug)}/"`);
      expect(text(html)).toContain("Federal programs only");
    }
  });

  it("says on the state-and-local page that it is the state government's audit", () => {
    const mn = placeOf("27");
    if (mn === undefined) throw new Error("no Minnesota");
    expect(text(findingsSection(data, mn, "state_and_local"))).toContain(
      "This is the state government's audit",
    );
  });
});

describe("each place's findings page", () => {
  // A place with no single audit on file keeps its Audits tab and says so in the file's words
  // (redesign §4.1: "that's a finding in itself, not an empty tab").
  it("exists for every place with a findings file, saying so when no audit is on file", () => {
    for (const file of files()) {
      const place = placeOf(file.placeId);
      if (place === undefined) continue;
      const path = findingsPath(place.place.slug);
      expect(detail.has(path), file.name).toBe(true);
      if (file.audits.length === 0)
        expect(text(detail.get(path) ?? ""), file.name).toContain(
          file.note ?? "No single audit on file",
        );
    }
  });

  it("lists every finding of both audits, once, with the audits' own counts", () => {
    for (const file of files()) {
      const place = placeOf(file.placeId);
      const html = place === undefined ? undefined : detail.get(findingsPath(place.place.slug));
      if (html === undefined) continue;
      const all = file.audits.flatMap((a) => a.findings);
      expect(html.match(/<li class="af-item/g)?.length ?? 0, file.name).toBe(all.length);
      for (const a of file.audits) {
        const start = html.indexOf(`id="audit-${a.auditYear}"`);
        const end = html.indexOf("</section>", start);
        const section = html.slice(start, end);
        if (a.counts.findings > 0) expect(stats(section), file.name).toEqual(expectedStats(a));
        for (const f of a.findings)
          expect(section, `${file.name} ${f.referenceNumber}`).toContain(
            `<span class="af-ref">${esc(f.referenceNumber)}</span>`,
          );
      }
    }
  });

  it("labels every summary as from the auditor's description, next to its source links", () => {
    let summaries = 0;
    let none = 0;
    for (const file of files()) {
      const place = placeOf(file.placeId);
      const html = place === undefined ? undefined : detail.get(findingsPath(place.place.slug));
      if (html === undefined) continue;
      const items = html.split('<li class="af-item').slice(1);
      const findings = file.audits.flatMap((a) => a.findings.map((f) => ({ a, f })));
      expect(items.length).toBe(findings.length);
      for (const chunk of items) {
        // One finding, up to the end of its source line.
        const item = withPopovers(chunk.slice(0, chunk.indexOf("</p>\n</li>")), html);
        expect(item).toContain("Read the auditor's text");
        // The auditor's full text, in the PDF, and the FAC report.
        expect(item).toContain('href="https://app.fac.gov/dissemination/report/pdf/');
        expect(item).toMatch(
          /<a class="af-receipt" href="https:\/\/app\.fac\.gov\/dissemination\/summary\/\d{4}-\d{2}-[A-Z]+-\d{10}">/,
        );
        const summary = /<p class="af-summary">([^<]*)<\/p>/.exec(item);
        if (summary === null) {
          // No summary: only the auditor's text.
          none += 1;
          expect(item).not.toContain(SUMMARY_LABEL);
          continue;
        }
        summaries += 1;
        const shortened = capture(summary, 1).endsWith("…");
        expect(item).toContain(
          `<span class="af-origin">${SUMMARY_LABEL}${shortened ? ` ${SHORTENED}` : ""}</span>`,
        );
        if (!shortened) expect(item).not.toContain(SHORTENED);
      }
      // Each summary is the data's own, word for word; a null summary renders none.
      for (const { f } of findings)
        if (f.summary !== null)
          expect(html).toContain(`<p class="af-summary">${esc(f.summary)}</p>`);
    }
    const all = files().flatMap((f) => f.audits.flatMap((a) => a.findings));
    expect(summaries).toBe(all.filter((f) => f.summary !== null).length);
    expect(none).toBe(all.filter((f) => f.summary === null).length);
    expect(summaries).toBeGreaterThan(3000);
    expect(none).toBeGreaterThan(0);
  });

  it("never renders a summary without its label and a source link", () => {
    for (const html of detail.values()) {
      const summaries = html.match(/<p class="af-summary">/g)?.length ?? 0;
      expect(
        html.match(/<span class="af-origin">From the auditor's description/g)?.length ?? 0,
      ).toBe(summaries);
      // Every finding, with or without a summary, links its FAC report.
      expect(
        html.match(/<a class="af-receipt" href="https:\/\/app\.fac\.gov\//g)?.length ?? 0,
      ).toBe(html.match(/<li class="af-item/g)?.length ?? 0);
    }
  });

  it('says "AI-written" nowhere, on any page', { timeout: 60_000 }, () => {
    const check = (html: string): void => {
      expect(html).not.toMatch(/AI-written|written by an AI|AI model/i);
      expect(html).not.toContain("af-ai");
    };
    for (const html of detail.values()) check(html);
    check(renderFindingsNational(data, data.findings.summary!));
    // Every place's pages, a place at a time, so they are never all held at once.
    for (const p of data.places) for (const r of renderPlace(data, p)) check(r.html);
    expect(JSON.stringify(GLOSSARY)).not.toMatch(/AI-written|written by an AI/i);
  });

  it("shows a file's note on its findings page and place page, not only without audits", () => {
    const note = (id: string) => entryOf(data.findings.byPlace, id).note!;
    const mt = detail.get("mt/audit-findings") ?? "";
    expect(note("30")).toMatch(/two fiscal years/);
    expect(mt).toContain(esc(note("30")));
    expect(mt).toContain('class="block-note af-note"');
    const mtPlace = placeOf("30")!;
    expect(findingsSection(data, mtPlace, "state_government")).toContain(esc(note("30")));
    // A place without a note shows none.
    const mn = detail.get("mn/minneapolis/audit-findings") ?? "";
    expect(mn).not.toContain("af-note");
    // New Mexico has no audit: its note is the whole section.
    expect(findingsSection(data, placeOf("35")!, "state_government")).toContain(esc(note("35")));
  });

  it("says when one audit covers two fiscal years (Montana)", () => {
    const html = detail.get("mt/audit-findings") ?? "";
    expect(text(html)).toContain("Fiscal 2024 and 2025 audit");
    expect(text(html)).toContain("These counts are for 24 months");
  });

  it("offers type filters on long lists only, each with a target", () => {
    const mt = detail.get("mt/audit-findings") ?? "";
    for (const id of [
      "material-weakness",
      "significant-deficiency",
      "repeat",
      "questioned-costs",
    ]) {
      expect(mt).toContain(`id="${id}"`);
      expect(mt).toContain(`href="#${id}"`);
    }
    expect(detail.get("mn/minneapolis/audit-findings")).not.toContain('class="af-filter"');
  });
});

describe("the national view", () => {
  it("shows each place's latest counts, equal to its own findings file", () => {
    const summary = data.findings.summary;
    if (summary === null) throw new Error("no findings summary");
    const html = renderFindingsNational(data, summary);
    const byName = html.slice(html.indexOf('<tbody class="st-by-0">'));
    for (const entry of summary.places) {
      const file = data.findings.byPlace.get(entry.placeId);
      const place = placeOf(entry.placeId);
      if (place === undefined || file === undefined) continue;
      const latest = entry.latest;
      expect(latest?.reportId ?? null, entry.name).toBe(file.audits[0]?.reportId ?? null);
      if (latest === null) continue;
      expect(latest.counts, entry.name).toEqual(file.audits[0]?.counts);
      const href = `href="/${findingsPath(place.place.slug)}/"`;
      const row = byName.slice(byName.indexOf(href), byName.indexOf("</tr>", byName.indexOf(href)));
      const cells = [...row.matchAll(/<td class="st-num">([^<]*)</g)].map((m) => m[1]);
      expect(cells.slice(0, 3), entry.name).toEqual([
        latest.counts.findings.toLocaleString("en-US"),
        latest.counts.materialWeaknesses.toLocaleString("en-US"),
        latest.counts.repeatFindings.toLocaleString("en-US"),
      ]);
    }
  });

  it("starts in name order, explains the counts and doesn't rank", () => {
    const summary = data.findings.summary;
    if (summary === null) throw new Error("no findings summary");
    const html = renderFindingsNational(data, summary);
    const words = text(html);
    expect(words).toContain("a stricter auditor, not just weaker controls");
    expect(words).not.toMatch(/\bworst\b|\bbest\b|\branked\b|\brank\b/i);
    expect(html).toMatch(
      /<input class="st-opt-0" type="radio" name="state-findings-sort" value="name" checked>/,
    );
  });
});

describe("findings wording", () => {
  const types = {
    materialWeakness: false,
    significantDeficiency: false,
    questionedCosts: false,
    repeatFinding: false,
    modifiedOpinion: false,
    otherMatters: false,
    otherFindings: false,
  };
  const finding = (t: Partial<typeof types>, ref = "2025-001", program = "Program A"): Finding => ({
    referenceNumber: ref,
    program,
    agency: "Agency",
    // One Assistance Listing number per program name, as in the data.
    programs: [
      {
        aln: `10.${String(program.charCodeAt(program.length - 1)).padStart(3, "0")}`,
        name: program,
        agency: "Agency",
      },
    ],
    programCount: 1,
    complianceRequirements: [],
    types: { ...types, ...t },
    priorReferenceNumbers: t.repeatFinding === true ? ["2024-003"] : [],
    summary: "A summary long enough to pass.",
    summaryBy: "excerpt",
    excerpt: "Finding text.",
  });
  const audit = (findings: Finding[], start = "2024-07-01", end = "2025-06-30"): Audit => {
    const n = (f: (x: Finding) => boolean) => findings.filter(f).length;
    return {
      reportId: "2025-06-GSAFAC-0000000001",
      auditee: "Example",
      auditYear: 2025,
      fiscalYearStart: start,
      fiscalYearEnd: end,
      auditorSigned: null,
      accepted: "2026-03-01",
      reportUrl: "https://app.fac.gov/dissemination/summary/2025-06-GSAFAC-0000000001",
      pdfUrl: "https://app.fac.gov/dissemination/report/pdf/2025-06-GSAFAC-0000000001",
      totalFederalExpended: 1,
      counts: {
        findings: findings.length,
        materialWeaknesses: n((x) => x.types.materialWeakness),
        significantDeficiencies: n((x) => x.types.significantDeficiency),
        repeatFindings: n((x) => x.types.repeatFinding),
        questionedCosts: n((x) => x.types.questionedCosts) > 0,
        findingsWithQuestionedCosts: n((x) => x.types.questionedCosts),
        modifiedOpinions: n((x) => x.types.modifiedOpinion),
      },
      findings,
    };
  };
  const state = { placeKind: "state" as const, placeId: "27" };
  const city = { placeKind: "city" as const, placeId: "2743000" };
  const plain = (s: string) => s.replaceAll(NBSP, " ");

  it("writes the lead's example sentence", () => {
    const list = [
      ...Array.from({ length: 3 }, (_, i) =>
        finding({ materialWeakness: true, repeatFinding: i < 2 }, `2025-00${i}`),
      ),
      ...Array.from({ length: 9 }, (_, i) =>
        finding({ significantDeficiency: true, repeatFinding: i < 3 }, `2025-1${i}`),
      ),
    ];
    expect(plain(auditSentence(state, audit(list)))).toBe(
      "In the state government's single audit of its federal programs for fiscal 2025, the auditor reported 12 findings, including 3 material weaknesses; 5 repeat earlier findings.",
    );
    expect(plain(auditDetail(audit(list)))).toBe("Of the 12, 9 were significant deficiencies.");
  });

  it("handles none, one and all", () => {
    expect(plain(auditSentence(city, audit([])))).toBe(
      "In the city government's single audit of its federal programs for fiscal 2025, the auditor reported no findings.",
    );
    expect(
      plain(auditSentence(city, audit([finding({ materialWeakness: true, repeatFinding: true })]))),
    ).toBe(
      "In the city government's single audit of its federal programs for fiscal 2025, the auditor reported 1 finding, a material weakness; it repeats an earlier finding.",
    );
    const two = audit([
      finding({ significantDeficiency: true, questionedCosts: true }),
      finding({ significantDeficiency: true, questionedCosts: true }, "2025-002"),
    ]);
    expect(plain(auditSentence(city, two))).toContain(
      "2 findings, none of them material weaknesses.",
    );
    expect(auditDetail(two)).toBe(
      "Both were significant deficiencies, and the auditor questioned costs in both.",
    );
    expect(auditSentence({ placeKind: "state", placeId: "11" }, two)).toContain(
      "the District government's",
    );
  });

  it("names an audit of two fiscal years as both", () => {
    const a = audit([finding({ materialWeakness: true })], "2023-07-01", "2025-06-30");
    const period = auditPeriod(a);
    expect(period.twoYears).toBe(true);
    expect(plain(period.short)).toBe("fiscal 2024 and 2025");
    expect(plain(period.months)).toBe("July 2023 to June 2025");
    expect(plain(auditSentence(state, a))).toContain(
      "for fiscal 2024 and 2025, one audit covering both years,",
    );
    expect(
      plain(auditPeriod({ fiscalYearStart: "2025-01-01", fiscalYearEnd: "2025-12-31" }).months),
    ).toBe("January to December 2025");
  });

  it("tags types before flags, and every finding has a type", () => {
    expect(
      findingTags(
        finding({ materialWeakness: true, repeatFinding: true, questionedCosts: true }),
      ).map((t) => t.label),
    ).toEqual(["Material weakness", "Repeat of 2024-003", "Questioned costs"]);
    expect(findingTags(finding({ otherMatters: true })).map((t) => t.label)).toEqual([
      "Other finding",
    ]);
  });

  it("groups by program, most findings first, keeping the auditor's order", () => {
    const groups = byProgram([
      finding({}, "2025-001", "B"),
      finding({}, "2025-002", "A"),
      finding({}, "2025-003", "A"),
    ]);
    expect(groups.map((g) => g.program)).toEqual(["A", "B"]);
    expect(groups[0]?.findings.map((f) => f.referenceNumber)).toEqual(["2025-002", "2025-003"]);
  });

  it("groups one program as one, whatever the auditor called it (QA states-b 7, cities-a P11)", () => {
    const at = (f: Finding, aln: string, names: string[] = [f.program]): Finding => ({
      ...f,
      programs: names.map((name, i) => ({
        aln: i === 0 ? aln : `${aln}${i}`,
        name,
        agency: "Agency",
      })),
      programCount: names.length,
    });
    // The same Assistance Listing number under two names, and a COVID-19 prefix: one group.
    const names = programNames([
      { findings: [at(finding({}, "2025-001", "Grants to States for Medicaid"), "93.778")] },
      { findings: [at(finding({}, "2024-001", "Medical Assistance Program"), "93.778")] },
    ]);
    expect(names.get("93.778")).toBe("Grants to States for Medicaid");
    const old = byProgram(
      [at(finding({}, "2024-001", "Medical Assistance Program"), "93.778")],
      names,
    );
    expect(old.map((g) => g.program)).toEqual(["Grants to States for Medicaid"]);
    expect(cleanProgram("COVID-19 - Coronavirus State and Local Fiscal Recovery Funds")).toBe(
      "Coronavirus State and Local Fiscal Recovery Funds",
    );
    // A finding about a program and one more goes under the program it leads with.
    const foster = byProgram([
      at(finding({}, "2025-018", "Foster Care Title IV-E"), "93.658"),
      at(finding({}, "2025-010", "Foster Care Title IV-E and 1 other program"), "93.658", [
        "Foster Care Title IV-E",
        "Adoption Assistance",
      ]),
    ]);
    expect(foster.map((g) => [g.program, g.findings.length])).toEqual([
      ["Foster Care Title IV-E", 2],
    ]);
    // A cluster is one group, with a gloss, and takes the findings led by its programs.
    const aging = byProgram([
      at(finding({}, "2025-011", "Aging Cluster"), "93.044", ["A", "B"]),
      at(finding({}, "2025-009", "Special Programs for the Aging and 7 other programs"), "93.044", [
        "A",
        "B",
        "C",
      ]),
    ]);
    expect(aging).toHaveLength(1);
    expect(aging[0]?.program).toBe(clusterTitle("Aging Cluster"));
    expect(aging[0]?.program).toMatch(/^Aging Cluster \(services and meals for older adults/);
  });

  it("accounts for every finding in the detail line (QA states-a, Iowa)", () => {
    const audit = {
      counts: {
        findings: 9,
        materialWeaknesses: 0,
        significantDeficiencies: 4,
        repeatFindings: 7,
        questionedCosts: false,
        findingsWithQuestionedCosts: 0,
        modifiedOpinions: 0,
      },
    } as unknown as Audit;
    expect(auditDetail(audit)).toBe(
      "Of the 9, 4 were significant deficiencies and 5 were other findings.",
    );
  });
});
