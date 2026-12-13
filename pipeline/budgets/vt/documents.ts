// The State of Vermont's budget documents that this workspace fetches, kept apart from the place
// file so ./prefetch.ts can download them one at a time.
//
// Vermont budgets one fiscal year at a time (July 1 to June 30). The Governor presents a
// recommended budget in January; the General Assembly passes the appropriations act (the "Big
// Bill") in May or June. Every document read here is published by the Department of Finance and
// Management (DFM) on finance.vermont.gov:
//
// - Proposed: the Governor's recommended AFDETA, the appropriations bill line by line as the
//   Governor recommends it ("2027 APPROPRIATIONS BILL ... 2027 Governor's Recommend"), and the
//   Governor's budget summary (the "Budget Summary", earlier the "Executive Budget Summary"), for
//   its General Fund Summary (the consensus revenue forecast the recommendation rests on) and the
//   date the recommendation was presented.
// - Adopted: the AFDETA of the Governor's Budget Adjustment for the same year, whose first figure
//   column is the act as passed ("Conference Committee As Passed"), and the Budget Adjustment
//   worksheet, whose "As Passed" heading names the act ("2025 Act. 27"). The act itself is on
//   legislature.vermont.gov and the Joint Fiscal Office's summaries on ljfo.vermont.gov; neither
//   could be read from this workspace (see ./50.ts), so the act is read as DFM restates it.
//
// robots.txt, read before any download (2026-12-13): finance.vermont.gov has one "*" group of
// page-level rules (/core/, /profiles/, /admin/, /search/, /user/..., calendars and a few README
// files; "Disallow: /documents/*" is commented out) and no file-type rule; the PDFs under
// /sites/finance/files/documents/ are allowed. Its Crawl-Delay: 1 is set only for a group of named
// live-fetch agents, not for "*"; ./prefetch.ts waits three seconds between downloads anyway. The
// groups that refuse ClaudeBot, anthropic-ai and other AI crawlers do not name our agent. No
// request was answered with a bot block.
import type { DocumentSpec } from "../lib/place.ts";

export const DFM = "State of Vermont, Department of Finance and Management";

const TERMS =
  "Public record published by the State of Vermont; no license stated, reused as a public record with attribution";

const BASE = "https://finance.vermont.gov/sites/finance/files/documents/";

export interface VtYear {
  fy: number;
  /** The Governor's recommended AFDETA. */
  govRec: string;
  /** The Governor's budget summary for the year. */
  summary: { file: string; title: string };
  /** The Budget Adjustment AFDETA (the act as passed) and worksheet, where published. */
  adjustment: { afdeta: string; worksheet: string } | null;
  /** Why the year has no adopted snapshot. */
  noAdopted?: string;
}

export const YEARS: VtYear[] = [
  {
    fy: 2027,
    govRec: "FY27 Gov Rec AFDETA 1.22.26.pdf",
    summary: {
      file: "FY2027 Budget Summary FINAL.pdf",
      title: "FY 2027 Budget Summary: Fiscal Year 2027 Governor's Budget Recommendations",
    },
    adjustment: null,
    noAdopted:
      "The Fiscal Year 2027 appropriations act is not recorded: the act and the bill records are on legislature.vermont.gov and the Joint Fiscal Office's \"as passed\" summaries on ljfo.vermont.gov, neither of which could be read from this workspace, and the Department of Finance and Management restates the act only in the Governor's Budget Adjustment, which for Fiscal Year 2027 is not yet published (it is presented in December or January).",
  },
  {
    fy: 2026,
    govRec: "FY26 Gov Rec AFDETA.pdf",
    summary: {
      file: "FY2026 Budget Summary FINAL.pdf",
      title: "FY 2026 Budget Summary: Fiscal Year 2026 Governor's Budget Recommendations",
    },
    adjustment: {
      afdeta: "FY26 BAA AFDETA 1.20.26.pdf",
      worksheet: "FY2026 Budget Adjustment Worksheet.pdf",
    },
  },
  {
    fy: 2025,
    govRec: "FY25_AFDETA.pdf",
    summary: {
      file: "FY2025_Executive_Budget_Summary_FINAL.pdf",
      title: "FY 2025 Executive Budget Summary: Fiscal Year 2025 Governor's Budget Recommendations",
    },
    adjustment: {
      afdeta: "FY25 BAA AFDETA.pdf",
      worksheet: "FY25 BAA Worksheet_General_Assembly.pdf",
    },
  },
  {
    fy: 2024,
    govRec: "AFDETA_FY2024.pdf",
    summary: {
      file: "FY2024_Executive_Budget_Summary_0.pdf",
      title: "FY 2024 Executive Budget Summary: Fiscal Year 2024 Governor's Budget Recommendations",
    },
    adjustment: { afdeta: "FY24_BAA_AFDETA.pdf", worksheet: "FY24_BAA_Worksheet_Final_V2.pdf" },
  },
  {
    fy: 2023,
    govRec: "FY23_AFDETA.pdf",
    summary: {
      file: "Little_Budget_Book_FY23_FINAL.pdf",
      title: "FY 2023 Executive Budget Summary: Fiscal Year 2023 Governor's Budget Recommendations",
    },
    adjustment: { afdeta: "AFDETA_FY2023.pdf", worksheet: "FY23_BAA_Worksheet_Summary.pdf" },
  },
  {
    fy: 2022,
    govRec: "FY2022_AFDETA.pdf",
    summary: {
      file: "FY_2022_Executive_Budget_Summary_revised.pdf",
      title: "FY 2022 Executive Budget Summary: Fiscal Year 2022 Governor's Budget Recommendations",
    },
    adjustment: null,
    noAdopted:
      "The Fiscal Year 2022 appropriations act (2021 Act 74) is not recorded: the act is on legislature.vermont.gov and the Joint Fiscal Office's summaries on ljfo.vermont.gov, neither of which could be read from this workspace, and the Department of Finance and Management's archive has no AFDETA of the Fiscal Year 2022 Budget Adjustment. Its Budget Adjustment worksheet prints one \"As Passed\" row ($9,230,433,533), but on a basis the worksheet does not state and which differs from year to year (in Fiscal Years 2023 and 2024 it equals the base sections of the act, in 2025 and 2026 neither the base sections nor the whole act), so it is not used.",
  },
];

/** Document ids for a year. */
export function ids(fy: number) {
  return {
    govRec: `fy${fy}-gov-rec-afdeta`,
    summary: `fy${fy}-budget-summary`,
    adjustment: `fy${fy}-baa-afdeta`,
    worksheet: `fy${fy}-baa-worksheet`,
  };
}

const fileName = (name: string) => name.replace(/[^A-Za-z0-9._-]+/g, "_");

function doc(id: string, title: string, name: string, coversYear: number): DocumentSpec {
  return {
    id,
    title,
    publisher: DFM,
    url: BASE + encodeURIComponent(name).replace(/%2F/g, "/"),
    format: "pdf",
    file: fileName(name),
    coversYear,
    terms: TERMS,
  };
}

export const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((y) => {
  const id = ids(y.fy);
  const out = [
    doc(
      id.govRec,
      `Fiscal Year ${y.fy} Governor's Recommended Budget: AFDETA (appropriations bill by section, as recommended)`,
      y.govRec,
      y.fy,
    ),
    doc(id.summary, y.summary.title, y.summary.file, y.fy),
  ];
  if (y.adjustment)
    out.push(
      doc(
        id.adjustment,
        `Fiscal Year ${y.fy} Governor's Recommended Budget Adjustment: AFDETA (appropriations act as passed, and the adjustment)`,
        y.adjustment.afdeta,
        y.fy,
      ),
      doc(
        id.worksheet,
        `Fiscal Year ${y.fy} Governor's Recommended Budget Adjustment worksheet`,
        y.adjustment.worksheet,
        y.fy,
      ),
    );
  return out;
});
