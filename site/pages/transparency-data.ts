// What the transparency pages read: the normalized evidence, the scores and the Federal Audit
// Clearinghouse file, validated once by the build. The build fails if scores.json is out of date
// with the evidence, so the page never shows a score its own receipts don't support.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { validateFacFile, type FacFile } from "../../schema/transparency-fac.ts";
import { type Evidence } from "../../schema/transparency-evidence.ts";
import { readEvidenceDir } from "../../shared/transparency.ts";
import { scoreAll } from "../../shared/transparency.ts";
import { validateScores, type ScoresFile } from "../../schema/transparency-scores.ts";
import { exists } from "../load.ts";
import type { SiteData } from "./data.ts";
import { PUBLISH_TRANSPARENCY_SCORES } from "./transparency-publish.ts";

export interface TransparencyData {
  evidence: ReadonlyMap<string, readonly Evidence[]>;
  scores: ScoresFile;
  fac: FacFile;
  /** Show scores, ranks and bands; otherwise only the evidence (PUBLISH_TRANSPARENCY_SCORES). */
  publishScores: boolean;
}

/** SiteData as the build passes it to pages: with the transparency data when it exists. */
export type WithTransparency = SiteData & { transparency: TransparencyData | null };

/** The transparency data a page was given, or null (pages then leave the card out). */
export function transparencyOf(data: SiteData): TransparencyData | null {
  return "transparency" in data ? (data as WithTransparency).transparency : null;
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

/** Loads data/transparency/, or returns null when the folder (or its scores) isn't there yet. */
export async function loadTransparency(DATA: string): Promise<TransparencyData | null> {
  const dir = join(DATA, "transparency");
  if (!(await exists(join(dir, "scores.json")))) return null;
  const evidence = readEvidenceDir(dir);
  const fac = validateFacFile(
    await readJson(join(dir, "fac-single-audit.json")),
    "data/transparency/fac-single-audit.json",
  );
  const scores = validateScores(
    await readJson(join(dir, "scores.json")),
    "data/transparency/scores.json",
  );
  if (!isDeepStrictEqual(scoreAll(evidence, fac), scores))
    throw new Error(
      "data/transparency/scores.json is out of date with the evidence; run npx tsx pipeline/transparency/score.ts",
    );
  return { evidence, scores, fac, publishScores: PUBLISH_TRANSPARENCY_SCORES };
}
