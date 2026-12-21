// Washington's reader for the omnibus operating appropriations bills (pipeline/budgets/wa/bill.ts):
// sections and their headings, appropriation blocks and their printed totals, program blocks
// inside a section, negative appropriations, the Governor's vetoes, page folios, and the count of
// General Fund—State lines that guards against a line the reader missed. Also the stage alias in
// pipeline/budgets/wa/aliases.ts and the place file's names.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { programName, sectionName } from "../../pipeline/budgets/wa/53.ts";
import { millions, readOutlookRevenue } from "../../pipeline/budgets/wa/outlook.ts";
import {
  blockMismatches,
  countGeneralFundStateLines,
  generalFundState,
  pageFolio,
  readBill,
} from "../../pipeline/budgets/wa/bill.ts";
import { itemAt, must } from "../../shared/must.ts";

/** A bill page: numbered lines, then the folio footer. */
const page = (lines: string[], folio: number) =>
  [
    ...lines.map((l, i) => `${String(i + 1).padStart(2)}   ${l}`),
    "",
    `                                    p. ${folio}                       SB 5167`,
  ].join("\n");

const PAGE_1 = page(
  [
    "    NEW SECTION.    Sec. 101.   FOR THE HOUSE OF REPRESENTATIVES",
    "General Fund—State Appropriation (FY 2026). . . . . . . . $65,168,000",
    "General Fund—State Appropriation (FY 2027). . . . . . . . $67,652,000",
    "        TOTAL APPROPRIATION. . . . . . . . . . . . . . . $132,820,000",
    "    NEW   SECTION.     Sec.   102.    FOR    THE   JOINT   LEGISLATIVE AUDIT AND",
    "REVIEW COMMITTEE",
    "Performance Audits of Government Account—State",
    "    Appropriation. . . . . . . . . . . . . . . . . . . .          $13,690,000",
    "        TOTAL APPROPRIATION. . . . . . . . . . . . . . .   $13,690,000",
    "    The appropriations in this section are subject to the following",
    "conditions and limitations: $300,000 of the general fund—state",
  ],
  1,
);

const PAGE_2 = page(
  [
    "    *NEW SECTION.   Sec. 201.   FOR THE DEPARTMENT OF SOCIAL AND HEALTH",
    "SERVICES—DEVELOPMENTAL DISABILITIES PROGRAM",
    "    (1) COMMUNITY SERVICES",
    "General Fund—State Appropriation (FY 2026). . . . . . .  $1,000,000",
    "General Fund—State Appropriation (FY 2027). . . . . . .  $2,000,000",
    "General Fund—Federal Appropriation. . . . . . . . . . .  $3,000,000",
    "        TOTAL APPROPRIATION. . . . . . . . . . . . . . .  $6,000,000",
    "    (2) INSTITUTIONAL SERVICES",
    "General Fund—State Appropriation (FY 2026). . . . . . .    $400,000",
    "General Fund—State Appropriation (FY 2027). . . . . . .    $500,000",
    "        TOTAL APPROPRIATION. . . . . . . . . . . . . . .    $900,000",
    "    NEW SECTION. Sec. 701. FOR THE OFFICE OF FINANCIAL MANAGEMENT—",
    "PERSONNEL SERVICES FEE RATE REDUCTION",
    "General Fund—State Appropriation (FY 2026). . . . . . . .    ($839,000)",
    "General Fund—State Appropriation (FY 2027). . . . . . . . ($839,000)",
    "        TOTAL APPROPRIATION. . . . . . . . . . . . . . . ($1,678,000)",
    "    NEW SECTION. Sec. 702. FOR THE DEPARTMENT OF RETIREMENT SYSTEMS—",
    "CONTRIBUTIONS TO RETIREMENT SYSTEMS",
    "    (1) There is appropriated for contributions to the judicial",
    "retirement system:",
    "General Fund—State Appropriation (FY 2026). . . . . . . .  $5,700,000",
    "        TOTAL APPROPRIATION. . . . . . . . . . . . . . .  $5,800,000",
    "    NEW SECTION.   Sec. 703.   COMPENSATION AND BENEFITS",
    "General Fund—State Appropriation (FY 2026). . . . . . . .  $3,038,000",
    "Recreational Fisheries Enhancement Account—State Appropriation $4,000",
    "        TOTAL APPROPRIATION. . . . . . . . . . . . . . . .  $3,042,000",
    "    Sec. 1101. 2024 c 376 s 101 (uncodified) is amended to read as",
    "follows:",
    "General Fund—State Appropriation (FY 2025). . . . . . . . $1,000",
  ],
  2,
);
const VETO =
  "     *Sec. 201 was partially vetoed. See message at end of chapter.\n     *Sec. 701 was vetoed. See message at end of chapter.";
const PAGES = [PAGE_1, `${PAGE_2}\n${VETO}`];

describe("Washington operating budget bills", () => {
  const { sections, folios } = readBill(PAGES);
  const bySection = (n: number) => sections.find((s) => s.number === n);

  it("reads every appropriation section with its heading, and skips sections that amend a law", () => {
    expect(sections.map((s) => s.number)).toEqual([101, 102, 201, 701, 702, 703]);
    expect(bySection(101)?.heading).toBe("FOR THE HOUSE OF REPRESENTATIVES");
    expect(bySection(102)?.heading).toBe("FOR THE JOINT LEGISLATIVE AUDIT AND REVIEW COMMITTEE");
    expect(bySection(201)?.heading).toBe(
      "FOR THE DEPARTMENT OF SOCIAL AND HEALTH SERVICES—DEVELOPMENTAL DISABILITIES PROGRAM",
    );
    expect(bySection(703)?.heading).toBe("COMPENSATION AND BENEFITS");
  });

  it("reads account lines that wrap, and each block's printed total", () => {
    const block = bySection(102)?.blocks[0];
    expect(block?.entries).toEqual([
      {
        label: "Performance Audits of Government Account—State Appropriation",
        amount: 13690000,
        page: 1,
      },
    ]);
    expect(block?.total?.amount).toBe(13690000);
    expect(bySection(703)?.blocks[0]?.entries.map((e) => e.amount)).toEqual([3038000, 4000]);
  });

  it("splits a section into its program blocks, and reads negative appropriations", () => {
    const dd = bySection(201);
    expect(dd?.blocks.map((b) => b.program)).toEqual([
      "(1) COMMUNITY SERVICES",
      "(2) INSTITUTIONAL SERVICES",
    ]);
    expect(
      generalFundState(must(dd, "dd"))
        .get(2026)
        ?.map((e) => e.amount),
    ).toEqual([1000000, 400000]);
    expect(generalFundState(must(bySection(701), "bySection(701)")).get(2027)?.[0]?.amount).toBe(
      -839000,
    );
    expect(bySection(702)?.blocks[0]?.program).toBe(
      "(1) There is appropriated for contributions to the judicial retirement system:",
    );
  });

  it("joins a program heading that wraps onto the next line", () => {
    const wrapped = page(
      [
        "    NEW SECTION. Sec. 213. FOR THE STATE HEALTH CARE AUTHORITY",
        "    (1) MEDICAL ASSISTANCE",
        "General Fund—State Appropriation (FY 2018). . . . . . . .  $1,000",
        "        TOTAL APPROPRIATION. . . . . . . . . . . . . . . .  $1,000",
        "    (2) PUBLIC EMPLOYEES' BENEFITS BOARD AND EMPLOYEE BENEFITS",
        "PROGRAMS",
        "State Health Care Authority Administration Account—",
        "    State Appropriation. . . . . . . . . . . . . . . . .     $42,061,000",
        "    (3) HEALTH BENEFIT EXCHANGE",
        "(4) SCHOOL EMPLOYEES",
        "General Fund—Federal Appropriation. . . . . . . . . . .  $7,000",
      ],
      3,
    );
    const hca = readBill([wrapped]).sections[0];
    expect(hca?.blocks.map((b) => b.program)).toEqual([
      "(1) MEDICAL ASSISTANCE",
      "(2) PUBLIC EMPLOYEES' BENEFITS BOARD AND EMPLOYEE BENEFITS PROGRAMS",
      "(4) SCHOOL EMPLOYEES",
    ]);
    expect(hca?.blocks[1]?.entries[0]?.label).toBe(
      "State Health Care Authority Administration Account— State Appropriation",
    );
  });

  it("marks the Governor's vetoes, whole and partial", () => {
    expect(bySection(201)?.veto).toBe("partial");
    expect(bySection(701)?.veto).toBe("full");
    expect(bySection(101)?.veto).toBeNull();
  });

  it("finds blocks whose lines do not add to the printed total", () => {
    expect(blockMismatches(sections)).toEqual([
      { section: 702, block: 0, lines: 5700000, total: 5800000 },
    ]);
  });

  it("counts every General Fund—State line the bill prints for a year, read or not", () => {
    expect(countGeneralFundStateLines(PAGES, 2026)).toBe(6);
    expect(countGeneralFundStateLines(PAGES, 2025)).toBe(1);
  });

  it("reads each page's folio from its footer", () => {
    expect(folios).toEqual(["1", "2"]);
    expect(pageFolio("no footer here")).toBeNull();
  });

  it("names sections and programs without the bill's FOR THE", () => {
    expect(
      sectionName("FOR THE DEPARTMENT OF SOCIAL AND HEALTH SERVICES—MENTAL HEALTH PROGRAM"),
    ).toBe("Department of Social and Health Services—Mental Health Program");
    expect(sectionName("FOR WASHINGTON STATE UNIVERSITY")).toBe("Washington State University");
    expect(programName("(2) INSTITUTIONAL SERVICES")).toBe("Institutional Services");
    expect(
      programName("(3) There is appropriated for contributions to the judicial retirement system:"),
    ).toBe("judicial retirement system");
  });
});

describe("Washington stage alias", () => {
  it("reads the Governor's bill as introduced as the proposed stage", () => {
    for (const column of [
      "SB 5167 as introduced, by request of Office of Financial Management: General Fund—State Appropriation (FY 2026)",
      "HB 1067 as introduced, by request of Office of Financial Management: General Fund—State Appropriation (FY 2019)",
      "SB 5092 as introduced, by request of Office of the Governor: General Fund—State Appropriation (FY 2022)",
    ])
      expect(aliasStage(column)).toBe("proposed");
  });

  it("does not match the enacted session law, other accounts, or the bare line", () => {
    for (const column of [
      "ESSB 5167, Chapter 424, Laws of 2025: General Fund—State Appropriation (FY 2026)",
      "ESSB 5167 as introduced, by request of Office of Financial Management: General Fund—State Appropriation (FY 2026)",
      "SB 5167 as introduced, by request of Office of Financial Management: General Fund—Federal Appropriation",
      "SB 5167 as introduced, by request of Office of Financial Management: TOTAL APPROPRIATION",
      "General Fund—State Appropriation (FY 2026)",
    ])
      expect(aliasStage(column)).toBeNull();
  });
});

// The Legislature's four-year outlook of the conference budget (pipeline/budgets/wa/outlook.ts),
// and the aliases that read its fiscal-year columns as the adopted budget's revenue estimate.
const OUTLOOK = [
  "                                           2019-21 Omnibus Operating Budget",
  "                                                     Proposed Final Budget",
  "                                                     Funds Subject to Outlook",
  "                                                             (Dollars in Millions)",
  "                                          FY 2018 FY 2019 2017-19 FY 2020 FY 2021 2019-21 FY 2022 FY 2023 2021-23",
  "Beginning Balance                            1,149   2,111  1,149    1,862   1,183  1,862     446      19     446",
  "Current Revenues                           22,143   23,964      46,106     24,715    25,840   50,555   27,003   28,218   55,221",
  " March 2019 Revenue Forecast               22,143   23,964      46,106     24,715    25,840   50,555   26,730   27,629   54,358",
  " Addtl Revenue Based on 4.5% Growth             0        0           0          0         0        0      273      589      863",
  " Rate Assumption",
  "Other Resource Changes                       -198     -542        -740        -44       136       92      188      148      336",
  " GF-S Transfer to BSA (1%)                   -216     -223        -440       -243      -255     -497     -263     -273     -536",
].join("\n");

describe("Washington budget outlook", () => {
  it("reads the revenue block's total and rows, a wrapped label joined", () => {
    const r = readOutlookRevenue(OUTLOOK);
    expect(r.title).toBe(
      "2019-21 Omnibus Operating Budget, Proposed Final Budget, Funds Subject to Outlook",
    );
    expect(r.columns[3]).toBe("FY 2020");
    expect(r.total.label).toBe("Current Revenues");
    expect(r.rows.map((x) => x.label)).toEqual([
      "March 2019 Revenue Forecast",
      "Addtl Revenue Based on 4.5% Growth Rate Assumption",
    ]);
    expect(millions(itemAt(must(r.rows[0], "the first row").figures, 3))).toBe(24_715_000_000);
  });

  it("refuses a block row with too few figures", () => {
    expect(() => readOutlookRevenue(OUTLOOK.replace("   25,840   50,555   26,730", ""))).toThrow(
      /is not a row of the block/,
    );
  });

  it("reads the outlook of the passed conference budget as adopted, by its edition", () => {
    for (const edition of [
      "2025-27 Omnibus Operating Budget, Conference Proposal (H-2387), Funds Subject to Outlook",
      "2023-25 Omnibus Operating Budget, Conference Proposal H-2006, Funds Subject to Outlook",
      "2019-21 Omnibus Operating Budget, Proposed Final Budget, Funds Subject to Outlook",
      "OUTLOOK: June 30th Proposed Compromise, Near GF-S & Opportunity Pathways Account",
    ])
      expect(aliasStage(`${edition}: FY 2026`)).toBe("adopted");
    // A chamber's own budget, a biennium column and a bare forecast stay refused.
    expect(
      aliasStage(
        "2025-27 Omnibus Operating Budget, ESSB 5167 as Passed Senate, Funds Subject to Outlook: FY 2026",
      ),
    ).toBeNull();
    expect(
      aliasStage(
        "2025-27 Omnibus Operating Budget, Conference Proposal (H-2387), Funds Subject to Outlook: 2025-27",
      ),
    ).toBeNull();
    expect(aliasStage("Mar 2025 Revenue Forecast (NGF-O): FY 2026")).toBeNull();
  });
});
