// Wyoming's readers (pipeline/budgets/wy/readers.ts) on page text as pdftotext -layout prints it:
// LSO's bill summary with the Governor's vetoes shown in place, the Fiscal Profile's columns and
// the bill digest. No raw files needed.
import { describe, expect, it } from "vitest";
import { aliasStage, STAGE_ALIASES } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/wy/aliases.ts";
import {
  digestAction,
  readFundSummary,
  readProfileFigure,
} from "../../pipeline/budgets/wy/readers.ts";

// 2026 SF0001's summary, page 1: struck figures with a veto note, the figure in force under each.
const SUMMARY_2026 = [
  "Summary/Major Elements:",
  "This act contains the following appropriations, including appropriations contingent upon the",
  "enactment of other legislation:",
  "General Fund (GF)                    $3,402,050,711 [Increased by Governor’s veto; not overridden.]",
  "                                     $3,456,950,711*",
  "Federal Funds (FF)                   $2,188,146,505",
  "Public School Foundation Prog.(SFP) $2,271,196,743",
  "Other Funds (OF)                     $2,128,380,973 [Increased by Governor’s veto; not overridden.]",
  "                                     $2,182,752,503",
  "Total Appropriations                 $9,989,774,932",
  "                                    $10,099,046,462",
  "This act contains the following transfers from the General Fund or Other Funds, including transfers",
].join("\n");

// 2022 SF0001's summary: no veto changed a total.
const SUMMARY_2022 = [
  "This bill contains the following appropriations:",
  "",
  "Total Appropriations:",
  "    General Fund (GF) Appropriations and Transfers*: $2,872,955,172",
  "    Federal Fund (FF) Appropriations:                       $1,893,738,420",
  "    School Foundation Program Account (SFP) Appr.: $1,798,920,713",
  "    Other Fund Appropriations:                              $3,100,594,457",
  "    Total Appropriations in Budget Bill:                    $9,666,208,762",
].join("\n");

// The 2026 Fiscal Profile's General Fund page, its header and two rows.
const PROFILE_2026 = [
  " 3                                                                                     BY 25-26               BY 25-26              BY 25-26                 BY 27-28              BY 27-28",
  " 4                                                                                    Oct. CREG               Gov's Rec             Gov's Rec                Gov's Rec             Gov's Rec",
  " 5 General Fund (GF)                                                                     Status           Oct. CREG Status     Jan. CREG Status          Oct. CREG Status      Jan. CREG Status",
  " 9                    2025-26 (2027-28) Estimated Revenue                            $3,546,311,378         $3,546,311,378        $3,553,711,378            $3,742,800,000       $3,735,200,000",
  "22                    2026 Gov's and Courts' (JAC) Rec.                                                       ($56,026,069)         ($56,026,069)          ($3,398,357,303)     ($3,398,357,303)",
].join("\n");

describe("Wyoming bill summary", () => {
  it("reads the figure in force under a vetoed figure, and keeps the one as passed", () => {
    const s = readFundSummary(SUMMARY_2026);
    expect(s.rows.map((r) => [r.label, r.amount])).toEqual([
      ["General Fund (GF)", 3_456_950_711],
      ["Federal Funds (FF)", 2_188_146_505],
      ["Public School Foundation Prog.(SFP)", 2_271_196_743],
      ["Other Funds (OF)", 2_182_752_503],
    ]);
    expect(s.total.amount).toBe(10_099_046_462);
    expect(s.total.asPassed?.amount).toBe(9_989_774_932);
    expect(s.rows[0]?.asPassed).toEqual({
      amount: 3_402_050_711,
      note: "Increased by Governor’s veto; not overridden.",
    });
    expect(s.rows.reduce((a, r) => a + r.amount, 0)).toBe(s.total.amount);
  });

  it("reads a summary with no vetoes in its totals", () => {
    const s = readFundSummary(SUMMARY_2022);
    expect(s.rows.map((r) => r.label)).toEqual([
      "General Fund (GF) Appropriations and Transfers",
      "Federal Fund (FF) Appropriations",
      "School Foundation Program Account (SFP) Appr.",
      "Other Fund Appropriations",
    ]);
    expect(s.total.amount).toBe(9_666_208_762);
    expect(s.vetoNotes).toEqual([]);
    expect(s.rows.every((r) => r.asPassed === undefined)).toBe(true);
  });

  it("refuses a veto note with no figure in force under it", () => {
    const broken = SUMMARY_2026.replace(
      "                                     $3,456,950,711*\n",
      "",
    );
    expect(() => readFundSummary(broken)).toThrow(/veto note/);
  });
});

describe("Wyoming Fiscal Profile", () => {
  const govRecOct = { header: ["BY 27-28", "Gov's Rec", "Oct. CREG Status"] as const };

  it("reads the column whose three header lines match, not its neighbours", () => {
    const rec = readProfileFigure(PROFILE_2026, /Gov's and Courts' \(JAC\) Rec\./, govRecOct);
    expect(rec).toMatchObject({
      label: "2026 Gov's and Courts' (JAC) Rec.",
      printed: -3_398_357_303,
    });
    const revenue = readProfileFigure(PROFILE_2026, /Estimated Revenue/, govRecOct);
    expect(revenue.printed).toBe(3_742_800_000);
    const jan = readProfileFigure(PROFILE_2026, /Estimated Revenue/, {
      header: ["BY 27-28", "Gov's Rec", "Jan. CREG Status"],
    });
    expect(jan.printed).toBe(3_735_200_000);
  });

  it("stops on a blank cell in the column", () => {
    const blank = PROFILE_2026.replace(
      "($3,398,357,303)     ($3,398,357,303)",
      "                     ($3,398,357,303)",
    );
    expect(() => readProfileFigure(blank, /Gov's and Courts'/, govRecOct)).toThrow(/0 figures/);
  });
});

describe("Wyoming bill digest", () => {
  it("finds an action and its date", () => {
    const text =
      "2/20/2026   S 3rd Reading:Passed 20-10-1-0-0\n3/6/2026    Governor Signed and Line Item Vetoed\n";
    expect(digestAction(text, /^Governor Signed/)).toEqual({
      date: "2026-03-06",
      quote: "3/6/2026 Governor Signed and Line Item Vetoed",
    });
    expect(digestAction(text, /^H 3rd Reading/)).toBeNull();
  });
});

describe("Wyoming's approved \"Gov's Rec\" alias (proposed)", () => {
  it("reads the Fiscal Profile's Governor's recommendation columns as proposed", () => {
    expect(ALIASES).toHaveLength(1);
    expect(ALIASES[0]?.stage).toBe("proposed");
    expect(ALIASES[0]?.approved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(STAGE_ALIASES).toContain(ALIASES[0]);
    for (const header of [
      "BY 27-28 Gov's Rec Oct. CREG Status",
      "BY 25-26 Gov.'s Rec. Oct. CREG Status",
      "BY 23-24 Gov.'s Rec. Oct. CREG Status",
    ])
      expect(aliasStage(header), header).toBe("proposed");
  });

  it("matches no adopted column, nor the January rebalancing or the session status", () => {
    const pattern = ALIASES[0]?.pattern ?? /$^/;
    for (const header of [
      // The adopted columns: LSO's bill summary headings, as 56.ts records them.
      "This act contains the following appropriations, including appropriations contingent upon the enactment of other legislation",
      "This bill contains the following appropriations",
      // The enacted budget in LSO's later profiles, and the columns beside the recommendation.
      "BY 27-28 2026 Session Status",
      "BY 27-28 Gov's Rec Jan. CREG Status",
      "BY 25-26 Gov.'s Rec. Jan. CREG Status",
      "BY 25-26 Oct. CREG Status",
      // Only the whole header.
      "Total BY 27-28 Gov's Rec Oct. CREG Status",
    ])
      expect(pattern.test(header), header).toBe(false);
    expect(aliasStage("This bill contains the following appropriations")).toBeNull();
  });
});
