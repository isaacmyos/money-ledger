// "What auditors found": every place file validates, the roll-up adds up, every finding has a
// short neutral summary drawn from the auditor's condition statement (no names, no numbers the
// auditor did not give) and a short excerpt, and coverage matches the identified audits.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type PlaceFindings,
  validateFindingsSummary,
  validatePlaceFindings,
} from "../../schema/findings.ts";
import { validateSources } from "../../schema/validate.ts";
import {
  cleanProgramName,
  isNotAProgramName,
  readableName,
} from "../../pipeline/findings/labels.ts";
import { excerpt } from "../../pipeline/findings/extract.ts";
import { buildSummary, dangling, isUnsummarized } from "../../pipeline/findings/condition.ts";
import { redact, REDACTIONS_PATH, type RedactionLog } from "../../pipeline/findings/redact.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, lastOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data/findings");
const read = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));

const places: PlaceFindings[] = readdirSync(DIR)
  .filter((f) => /^\d+\.json$/.test(f))
  .map((f) => validatePlaceFindings(read(join(DIR, f)), f));
const summary = validateFindingsSummary(read(join(DIR, "summary.json")));
const sources = validateSources(read(join(ROOT, "data/sources/findings.json")), "findings sources");
const summaries = read(join(ROOT, "pipeline/findings/summaries.json")) as Record<string, string>;
const findings = places.flatMap((p) =>
  p.audits.flatMap((a) => a.findings.map((f) => ({ place: p, audit: a, f }))),
);

/** Findings that have a summary (summaryBy "excerpt"), with the summary typed as a string. */
const summarized = findings.flatMap((x) =>
  x.f.summary === null ? [] : [{ ...x, f: { ...x.f, summary: x.f.summary } }],
);

/** The auditor's full finding text from the cached FAC records, when they are present. */
let cached: Map<string, string> | null | undefined;
function sourceText(): Map<string, string> | null {
  if (cached !== undefined) return cached;
  const raw = join(ROOT, "data/raw/findings");
  const files = existsSync(raw)
    ? readdirSync(raw).filter((f) => /^findings-text-p\d+\.json$/.test(f))
    : [];
  if (files.length === 0) return (cached = null);
  cached = new Map();
  for (const file of files)
    for (const r of read(join(raw, file)) as {
      report_id: string;
      finding_ref_number: string;
      finding_text: string;
    }[])
      cached.set(
        `${r.report_id}#${r.finding_ref_number.trim()}`,
        r.finding_text.replace(/\s+/g, " "),
      );
  return cached;
}

describe("findings dataset", () => {
  it("covers the 50 states, DC and all 64 cities", () => {
    expect(places.filter((p) => p.placeKind === "state")).toHaveLength(51);
    const cities = (read(join(ROOT, "data/cities.json")) as { cities: { id: string }[] }).cities;
    expect(cities).toHaveLength(64);
    for (const c of cities)
      expect(
        places.some((p) => p.placeId === c.id),
        c.id,
      ).toBe(true);
  });

  it("has an audit for every place except New Mexico, which carries a note", () => {
    for (const p of places) {
      if (p.placeId === "35") {
        expect(p.audits).toHaveLength(0);
        expect(p.note).toMatch(/no statewide single audit/);
      } else {
        expect(p.audits.length, p.name).toBeGreaterThan(0);
        if (p.placeId !== "30" && p.placeId !== "15") expect(p.note, p.name).toBeNull();
      }
    }
  });

  it("says Hawaii's audit is one department's, with what it covered", () => {
    const hi = places.find((p) => p.placeId === "15")!;
    expect(firstOf(hi.audits).auditee).toMatch(/Department of Accounting and General Services/);
    expect(hi.note).toMatch(/^Hawaii has no single audit of its whole state government/);
    expect(hi.note).toContain("covered $701 million of federal spending in fiscal 2025");
  });

  it("notes that Montana's 2025 audit covers two fiscal years", () => {
    const mt = places.find((p) => p.placeId === "30")!;
    const latest = firstOf(mt.audits);
    expect(latest.auditYear).toBe(2025);
    expect(latest.counts.materialWeaknesses).toBe(78);
    expect(mt.note).toMatch(/two fiscal years/);
    // One name per audit, in the page's month style; the counts are in the sentence above it
    // (QA states-b, Montana rows).
    expect(mt.note).toMatch(/the fiscal 2024 and 2025 audit covers July 2023 to June 2025/);
    expect(mt.note).toMatch(/These counts are for 24 months/);
    expect(mt.note).not.toMatch(/material weaknesses/);
    // Every other audit covers a single year, so no other place needs the note.
    for (const p of places.filter((x) => x.placeId !== "30"))
      for (const a of p.audits) {
        const months =
          (Number(a.fiscalYearEnd.slice(0, 4)) - Number(a.fiscalYearStart.slice(0, 4))) * 12 +
          Number(a.fiscalYearEnd.slice(5, 7)) -
          Number(a.fiscalYearStart.slice(5, 7));
        expect(months, `${p.name} ${a.auditYear}`).toBeLessThanOrEqual(12);
      }
  });

  it("lists audits newest first and links each to its own FAC pages", () => {
    for (const p of places) {
      const years = p.audits.map((a) => a.auditYear);
      expect(years).toEqual([...years].sort((a, b) => b - a));
      for (const a of p.audits) {
        expect(a.reportUrl).toBe(`https://app.fac.gov/dissemination/summary/${a.reportId}`);
        expect(a.pdfUrl).toBe(`https://app.fac.gov/dissemination/report/pdf/${a.reportId}`);
        expect(a.fiscalYearEnd > a.fiscalYearStart).toBe(true);
        expect(a.accepted >= a.fiscalYearEnd).toBe(true);
      }
    }
  });

  it("points only to sources that exist", () => {
    const ids = new Set(sources.map((s) => s.id));
    for (const p of [...places, summary])
      for (const id of p.sourceIds) expect(ids.has(id), id).toBe(true);
    for (const s of sources) expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rolls up to the summary exactly", () => {
    expect(summary.places).toHaveLength(places.length);
    for (const row of summary.places) {
      const p = places.find((x) => x.placeId === row.placeId)!;
      expect(row.latest?.counts ?? null).toEqual(p.audits[0]?.counts ?? null);
      expect(row.previous?.counts ?? null).toEqual(p.audits[1]?.counts ?? null);
      expect(row.latest?.totalFederalExpended ?? null).toEqual(
        p.audits[0]?.totalFederalExpended ?? null,
      );
    }
    const latest = places.flatMap((p) => p.audits.slice(0, 1));
    const t = summary.totals.latestAudits;
    expect(t.findings).toBe(latest.reduce((n, a) => n + a.counts.findings, 0));
    expect(t.materialWeaknesses).toBe(latest.reduce((n, a) => n + a.counts.materialWeaknesses, 0));
    expect(t.totalFederalExpended).toBe(latest.reduce((n, a) => n + a.totalFederalExpended, 0));
    expect(summary.totals.audits).toBe(places.reduce((n, p) => n + p.audits.length, 0));
  });
});

describe("finding summaries", () => {
  it("has exactly one stored summary per finding", () => {
    const keys = findings.map(({ audit, f }) => `${audit.reportId}#${f.referenceNumber}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(summaries).sort()).toEqual([...keys].sort());
    for (const { audit, f } of findings) {
      const stored = summaries[`${audit.reportId}#${f.referenceNumber}`]!;
      // The "could not be summarized" notices are no summary: null, and summaryBy "none".
      expect(f.summary).toBe(isUnsummarized(stored) ? null : stored);
      expect(f.summaryBy).toBe(isUnsummarized(stored) ? "none" : "excerpt");
    }
  });

  it("keeps the schema strict about summaryBy", () => {
    const place = structuredClone(places.find((p) => p.placeId === "30")!);
    const f = firstOf(firstOf(place.audits).findings);
    expect(() => validatePlaceFindings({ ...place, audits: [] })).not.toThrow();
    f.summaryBy = "ai" as never;
    expect(() => validatePlaceFindings(place)).toThrow(/invalid/i);
    f.summaryBy = "none";
    expect(() => validatePlaceFindings(place)).toThrow(); // "none" needs a null summary
    f.summary = null;
    expect(() => validatePlaceFindings(place)).not.toThrow(); // "none" with null is valid
    f.summaryBy = "excerpt";
    expect(() => validatePlaceFindings(place)).toThrow(); // "excerpt" needs a string
  });

  it("has a null summary for exactly the 130 'could not be summarized' notices", () => {
    // 93 before the QA round; 37 more whose only candidate sentences point at text the summary
    // doesn't show (condition.ts, dangling).
    expect(findings.filter(({ f }) => f.summaryBy === "none").length).toBe(130);
    expect(summarized.length + 130).toBe(findings.length);
  });

  it("keeps every summary non-empty and to at most 40 words", () => {
    for (const { f } of summarized) {
      expect(f.summary.trim().length, f.referenceNumber).toBeGreaterThan(0);
      expect(f.summary, f.referenceNumber).toMatch(/[A-Za-z]{3,}/);
      expect(f.summary.split(/\s+/).length, f.summary).toBeLessThanOrEqual(40);
    }
  });

  it("keeps each summary to one or two sentences, ending in a period or a cut mark", () => {
    for (const { f } of summarized) {
      expect(f.summary.match(/[.!?](\s|$)/g)?.length ?? 0, f.summary).toBeLessThanOrEqual(2);
      // "…" marks a statement cut to fit; a summary can open with an amount or a count.
      expect(f.summary, f.summary).toMatch(/^[A-Z0-9$].*[.…]$/);
    }
  });

  it("names no individuals", () => {
    const title = /\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+[A-Z][a-z]+/;
    for (const { f } of summarized) expect(f.summary, f.summary).not.toMatch(title);
    // The auditee and auditor contact names from the cached FAC records, when present.
    const general = join(ROOT, "data/raw/findings/general.json");
    if (!hasRaw(general)) return;
    // Each name as written, as first and last name, and as initial and last name.
    const forms = new Set<string>();
    for (const r of read(general) as Record<string, string | null>[])
      for (const field of [
        "auditee_contact_name",
        "auditee_certify_name",
        "auditor_contact_name",
        "auditor_certify_name",
      ]) {
        const name = (r[field] ?? "")
          .replace(/[^A-Za-z' -]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const parts = name.toLowerCase().split(" ");
        if (parts.length < 2) continue;
        const first = firstOf(parts);
        const last = lastOf(parts);
        forms.add(name.toLowerCase());
        forms.add(`${first} ${last}`);
        forms.add(`${first[0]}. ${last}`);
      }
    expect(forms.size).toBeGreaterThan(0);
    const found = summarized.flatMap(({ f }) => {
      const text = f.summary.toLowerCase();
      return [...forms].filter((n) => text.includes(n)).map((n) => `${n}: ${f.summary}`);
    });
    expect(found).toEqual([]);
  });

  it("uses neutral words: no loaded adjectives, and 'fail' only where the auditor used it", () => {
    const loaded =
      /\b(egregious|blatant|careless|reckless|shocking|scandal|negligent|incompetent|mismanag\w*|squander\w*|poor(ly)?|disastrous|alarming)\b/i;
    for (const { f } of summarized) expect(f.summary, f.summary).not.toMatch(loaded);
    const text = sourceText();
    if (!text) return;
    for (const { audit, f } of summarized) {
      if (!/\bfail/i.test(f.summary)) continue;
      expect(text.get(`${audit.reportId}#${f.referenceNumber}`) ?? "", f.summary).toMatch(
        /\bfail/i,
      );
    }
  });

  it("takes every number in a summary from the auditor's text", () => {
    const text = sourceText();
    if (!text) return;
    for (const { audit, f } of summarized) {
      const source = text.get(`${audit.reportId}#${f.referenceNumber}`);
      expect(source, f.referenceNumber).toBeDefined();
      for (const n of f.summary.match(/\d[\d,.]*\d|\d/g) ?? [])
        expect(source!.includes(n.replace(/[.,]$/, "")), `${n}: ${f.summary}`).toBe(true);
    }
  });

  it("names no private person or firm in a summary or excerpt, and logs every redaction", () => {
    const log = read(REDACTIONS_PATH) as RedactionLog;
    let shown = 0;
    for (const { f } of findings)
      for (const text of [f.summary ?? "", f.excerpt]) {
        expect(redact(text).hits, text).toEqual([]);
        shown += (text.match(/\[(?:a )?(?:vendor|person)\]/g) ?? []).length;
      }
    expect(shown).toBe(log.summaries.length + log.excerpts.length);
    expect(shown).toBeGreaterThan(0);
  });

  it("keeps only a short excerpt of the auditor's text", () => {
    for (const { f } of findings) expect(f.excerpt.length).toBeLessThanOrEqual(301);
  });
});

describe("finding helpers", () => {
  it("cuts the excerpt at 300 characters and before contact details", () => {
    expect(excerpt("a ".repeat(400)).length).toBeLessThanOrEqual(301);
    expect(excerpt("Finding 1. Something happened. Contact: A Person, 555-0100")).toBe(
      "Finding 1. Something happened.",
    );
  });

  it("summarizes from the condition statement, not the criteria, cause or effect", () => {
    const info = {
      programs: [{ aln: "93.558", name: "Temporary Assistance for Needy Families", agency: "" }],
      clusters: [],
    };
    const raw = [
      "Criteria: The State must verify income before paying benefits.",
      "Condition: For 3 of 40 cases tested, the Department did not verify income before paying benefits of $12,345.",
      "Cause: Staff turnover. Effect: Benefits could be paid to ineligible families.",
    ].join("\n");
    const b = buildSummary(raw, info, { personNames: [] });
    expect(b.summary).toBe(
      "TANF: For 3 of 40 cases tested, the Department did not verify income before paying benefits of $12,345.",
    );
    expect(
      buildSummary("Condition: A long sentence ".repeat(30), info).summary.split(/\s+/).length,
    ).toBeLessThanOrEqual(35);
  });

  it("keeps a condition sentence whose parenthesis runs over a line break (review R2-I5)", () => {
    const info = {
      programs: [{ aln: "84.027", name: "Special Education Grants to States", agency: "" }],
      clusters: [],
    };
    const raw = [
      "Criteria: Charges must be supported.",
      "Condition and Context: Charges to Federal awards (Title IA, Special Education IDEA and IDEA Preschool, ESF –",
      "ESSER II and ARP ESSER III) for salaries and wages were not based on records that accurately reflect the work performed and were not properly allocated.",
      "Cause: Turnover.",
    ].join("\n");
    // Too long for 35 words, but the parenthesis is the subject's programs: it stays, and the cut
    // comes at the end.
    expect(buildSummary(raw, info).summary).toMatch(
      /^Charges to Federal awards \(Title IA, Special Education IDEA and IDEA Preschool, ESF – ESSER II and ARP ESSER III\) for salaries and wages were not based on records.*…$/,
    );
  });

  it("doesn't take a list item's 'However' caveat as the problem (review R2-I5)", () => {
    const info = {
      programs: [{ aln: "93.568", name: "Low-Income Home Energy Assistance", agency: "" }],
      clusters: [],
    };
    const raw = [
      "Condition and Context: While performing analytical procedures over benefit data we noted the following:",
      "• We tested 17 of 171 households that received overpayments and noted:",
      "o For 3 of 17 items tested the household received more than $750 in payments during the year. This resulted in $481.01 in questioned costs.",
      "o For 10 of 17 items tested the household received more than $750 in payments during the year. However, some of these payments were supplemental payments that are not counted toward the maximum payment limit.",
      "Cause: System edits were removed.",
    ].join("\n");
    const summary = buildSummary(raw, info).summary;
    expect(summary).not.toMatch(/some of these payments/i);
    expect(summary).toMatch(/3 of 17/);
  });

  it("doesn't spell out an acronym after a count or before 's (review R2-I5, minor)", () => {
    const info = {
      programs: [{ aln: "84.027", name: "Special Education Grants to States", agency: "" }],
      clusters: [],
    };
    const raw =
      "Criteria: Department Time Summary Reports (DTSR) must be approved.\nCondition: For the sample of 60 payroll transactions charged to the program, 4 DTSR’s were not approved.\nCause: Oversight.";
    expect(buildSummary(raw, info).summary).toMatch(/4 DTSR’s were not approved/);
  });

  it("starts the excerpt at the condition heading (review R2-M8)", () => {
    const raw =
      "2025-002 Reporting Prior Year Finding Number: N/A Type of Finding: Material Weakness Criteria: Reports must be filed. Condition: The Department did not file 3 of 12 monthly reports.";
    expect(excerpt(raw)).toBe("Condition: The Department did not file 3 of 12 monthly reports.");
    expect(excerpt("No heading here. Something happened.")).toBe(
      "No heading here. Something happened.",
    );
  });

  it("takes private people and firms out, and keeps public bodies (site review I2)", () => {
    const cases: [string, string][] = [
      [
        "The invoice for the Jill Geiger Consulting team that the Department of Human Services engaged with does not detail the work.",
        "The invoice for the [vendor] team that the Department of Human Services engaged with does not detail the work.",
      ],
      [
        "The contractor, Hornby Zeller Associates, did not provide the reports.",
        "The contractor, [a vendor], did not provide the reports.",
      ],
      [
        "Payments to Kids Express LLC were not supported.",
        "Payments to [a vendor] were not supported.",
      ],
      ["Patty’s Child Care Center Inc. was paid twice.", "[a vendor] was paid twice."],
      ["Deloitte & Touche LLP reviewed the system.", "[a vendor] reviewed the system."],
      [
        "LDH contracted with Gainwell Technologies, LLC. (Gainwell) to revalidate providers. Gainwell did not.",
        "LDH contracted with [a vendor] to revalidate providers. [a vendor] did not.",
      ],
      ["Per Mr. Smith, the forms were lost.", "Per [a person], the forms were lost."],
      ["Jane Q. Doe approved the claim.", "[a person] approved the claim."],
    ];
    for (const [input, output] of cases) expect(redact(input, ["Jane Doe"]).text).toBe(output);
    for (const kept of [
      "The Mississippi Home Corporation did not file the report.",
      "Emergency Solutions Grant subrecipients were not monitored.",
      "Saint Paul College did not return funds.",
      "The Karen Society of Nebraska was not monitored.",
      "IT Consulting costs were charged to the grant.",
      "West Virginia University did not report.",
    ])
      expect(redact(kept, []).text).toBe(kept);
  });

  it("puts all-capitals program names in readable case and keeps acronyms", () => {
    expect(readableName("TEMPORARY ASSISTANCE FOR NEEDY FAMILIES")).toBe(
      "Temporary Assistance for Needy Families",
    );
    expect(readableName("SNAP CLUSTER")).toBe("SNAP Cluster");
    expect(readableName("Medical Assistance Program")).toBe("Medical Assistance Program");
  });

  it("keeps acronyms and named parts when it puts names in readable case (QA cities-b)", () => {
    expect(readableName("RYAN WHITE HIV/AIDS PROGRAM PARTS A AND B")).toBe(
      "Ryan White HIV/AIDS Program Parts A and B",
    );
    expect(readableName("STAFFING FOR ADEQUATE FIRE AND EMERGENCY RESPONSE (SAFER)")).toBe(
      "Staffing for Adequate Fire and Emergency Response (SAFER)",
    );
    expect(cleanProgramName("FY22-23 WIOA ADULT - AA-36324-21-55-A-24")).toBe("WIOA Adult");
    expect(cleanProgramName("COVID-19 - Coronavirus State and Local Fiscal Recovery Funds")).toBe(
      "Coronavirus State and Local Fiscal Recovery Funds",
    );
    expect(cleanProgramName("FY23 ENDING THE HIV EPIDEMIC (4380) - GRT001462")).toBe(
      "Ending the HIV Epidemic",
    );
  });
});

describe("program names (QA states-b P7, states-c 7 and 29, cities-a M12)", () => {
  it("knows an agency name or 'Various' is no program name", () => {
    const hhs = "U.S. Department of Health and Human Services";
    expect(isNotAProgramName("U.S. Department of Health and Human Services (HHS)", hhs)).toBe(true);
    expect(isNotAProgramName("Department of Health and Human Services", hhs)).toBe(true);
    expect(isNotAProgramName("Various", "Miscellaneous federal programs")).toBe(true);
    expect(isNotAProgramName("Temporary Assistance for Needy Families", hhs)).toBe(false);
  });

  it("never files a finding under an agency name, and Texas's under programs", () => {
    for (const { place, f } of findings) {
      expect(f.program, `${place.name} ${f.referenceNumber}`).not.toMatch(
        /^(?:the )?(?:U\.S\. )?Department of|^Various\b/i,
      );
      for (const p of f.programs)
        expect(p.name, place.name).not.toMatch(/^(?:U\.S\. )?Department of/);
    }
    const tx = places.find((p) => p.placeId === "48")!;
    const tanf = tx.audits
      .flatMap((a) => a.findings)
      .find((f) => firstOf(f.programs).aln === "93.558");
    expect(tanf?.program).toBe("Temporary Assistance for Needy Families");
  });

  it("gives each Assistance Listing one name everywhere, and keeps what was filed", () => {
    const names = new Map<string, Set<string>>();
    for (const { f } of findings)
      for (const p of f.programs)
        names.set(p.aln, (names.get(p.aln) ?? new Set<string>()).add(p.name));
    for (const [aln, set] of names) expect([...set], aln).toHaveLength(1);
    const ky = places.find((p) => p.placeId === "21")!.audits.flatMap((a) => a.findings);
    expect(
      ky.some((f) => f.program === "MaryLee Allen Promoting Safe and Stable Families Program"),
    ).toBe(true);
    const balt = places.find((p) => p.placeId === "2404000")!.audits.flatMap((a) => a.findings);
    const wioa = balt.flatMap((f) => f.programs).find((p) => p.aln === "17.258");
    expect(wioa?.name).toBe("WIOA Adult Program");
    expect(wioa?.filedName).toMatch(/AA-36324/);
  });

  it("files a finding under its cluster or first program, with that program's agency", () => {
    for (const { f } of findings) {
      expect(f.program).not.toMatch(/ and \d+ other programs?$/);
      expect(f.agency).not.toBe("Several federal agencies");
    }
  });
});

describe("summaries that point at nothing (QA states-a 11, states-b, cities-a M15/M16, cities-b)", () => {
  it("rejects a pronoun with nothing before it, a missing list and a lower-case run-on", () => {
    const L = "Medicaid";
    for (const bad of [
      "Disaster Grants: These procedures were not in use during the audit period.",
      "They did not report those subawards to the FSRS, as required.",
      "CHIP: Such as review of premium collections, management indicated that reports were not available.",
      "TANF: Auditors noted that the Department submitted the following reports after the due dates.",
      "Medicaid: The City did not provide evidence supporting compliance with this requirement.",
      "LIHEAP: The following elements were not communicated: a.",
      "Medicaid: The Department excluded $1.2 million of food. incorrectly reported $4,481 of aid.",
      "Medicaid: 18 had instances of noncompliance: to the errors noted in the table, reports were late.",
      "Medicaid: Auditors noted the following errors: These errors occurred due to a lack of control.",
    ])
      expect(dangling(bad, bad.startsWith(`${L}: `) ? L : firstOf(bad.split(":"))), bad).toBe(true);
    for (const good of [
      "Medicaid: The Department could not provide documentation that reports were reviewed.",
      "Medicaid: Auditors noted the following: four claims had payment errors.",
      "Medicaid: The Agency failed to verify U.S. citizenship for participants.",
      "Medicaid: The City monitored the reports; however, no documentation was kept.",
    ])
      expect(dangling(good, L), good).toBe(false);
  });

  it("leaves no stored summary pointing at nothing, or cut inside an abbreviation", () => {
    for (const { place, f } of summarized) {
      const body = f.summary.replace(/^[^:]{1,90}:\s/, "");
      const where = `${place.name} ${f.referenceNumber}: ${f.summary}`;
      expect(body, where).not.toMatch(/^(?:This|These|They|Them|It|Its|Such|Those)\b/);
      expect(f.summary, where).not.toMatch(/[a-z]{2,}\.[A-Z]\.\s/);
      expect(f.summary, where).not.toMatch(/\bthe following\b(?![^.…]*:)/i);
      expect(f.summary, where).not.toMatch(
        /\b(?:daily|weekly|monthly|quarterly|annually) the [A-Z]/,
      );
    }
  });

  it("cuts Minnesota 2025-024 before the citation, not inside 'U.S.'", () => {
    const mn = places.find((p) => p.placeId === "27")!.audits.flatMap((a) => a.findings);
    const f = mn.find((x) => x.referenceNumber === "2025-024")!;
    expect(f.summary).toBe(
      "Medicaid: The Minnesota Department of Human Services was unable to provide documentation that demonstrates the control of the utilization of inpatient services.",
    );
    expect(mn.find((x) => x.referenceNumber === "2025-005")!.summary).toContain(
      "quarterly ETA-9130 reports",
    );
  });

  it("drops a lead-in that the next sentence repeats, past a '(continued)' (Pennsylvania 2025-014)", () => {
    const pa = places.find((p) => p.placeId === "42")!.audits.flatMap((a) => a.findings);
    const f = pa.find((x) => x.referenceNumber === "2025-014")!;
    expect(f.summary).not.toMatch(/the following[^:]*: The testing/);
    expect(f.summary).toContain("the Pennsylvania Department of Aging did not have");
  });
});
