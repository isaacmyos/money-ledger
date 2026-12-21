// Read the Minnesota site's published checkbook summaries: the data object embedded in its page
// (totals, agencies and categories by fiscal year), every payee of $5,000+ in a year, and the
// FY2026 agency-to-payee totals. The files are untrusted input, so each part used is validated.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { MN } from "./config.ts";
import { must } from "../../../shared/must.ts";

const yearValues = z.array(z.number());
const pageData = z.object({
  asof: z.string(),
  tot: z.record(z.string().regex(/^\d{4}$/), z.number()),
  AY: z.array(z.number().int()),
  agencies: z.array(z.tuple([z.string().min(1), yearValues, z.string()])),
  cats: z.array(z.tuple([z.string().min(1), yearValues])),
  S: z.record(z.string(), z.object({ n: z.number().int(), tot: z.number() })),
});
export type MnPageData = z.infer<typeof pageData>;

const payeesFile = z.object({
  years: z.array(z.number().int()),
  rows: z.array(z.array(z.union([z.string(), z.number()]))),
});
const agencyPayeesFile = z.record(z.string(), z.array(z.tuple([z.string(), z.number()])));

export interface MnData {
  page: MnPageData;
  payeeYears: number[];
  /** [name, whole dollars per payee year]. */
  payees: { name: string; dollars: number[] }[];
  agencyPayees2026: Map<string, { name: string; dollars: number }[]>;
  files: Record<"page" | "payees" | "agencyPayees", { url: string; sha256: string }>;
}

/** The JSON object literal that starts at `start` (a "{"), found by tracking strings and depth. */
export function jsonObjectAt(text: string, start: number): string {
  if (text[start] !== "{") throw new Error("Expected an object literal");
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  throw new Error("Unterminated object literal");
}

/** The page's object is JavaScript, not JSON: its NaN values (outside strings) become null. */
export function jsLiteralToJson(literal: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < literal.length; i++) {
    const ch = must(literal[i], "character i of literal");
    if (inString) {
      out += ch;
      if (ch === "\\") out += literal[++i] ?? "";
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (literal.startsWith("NaN", i)) {
      out += "null";
      i += 2;
    } else out += ch;
  }
  return out;
}

export function parsePageData(html: string): MnPageData {
  const marker = "const D=";
  const at = html.indexOf(marker);
  if (at < 0) throw new Error("The Minnesota page has no data object");
  let value: unknown;
  try {
    value = JSON.parse(jsLiteralToJson(jsonObjectAt(html, at + marker.length)));
  } catch (error) {
    throw new Error(
      `The Minnesota page's data object does not parse: ${String(error).slice(0, 200)}`,
      { cause: error },
    );
  }
  const parsed = pageData.safeParse(value);
  if (!parsed.success) throw new Error(`Minnesota page data: ${parsed.error.message}`);
  return parsed.data;
}

export async function fetchMn(options: FetchContext): Promise<MnData> {
  const get = async (file: string) => {
    const url = `${MN.siteBase}/${file}`;
    const rel = `data/raw/checkbooks/mn/${file}`;
    const entry = await cacheFile(options, url, rel, `Minnesota Money Ledger, ${file}`);
    return { url, sha256: entry.sha256, text: readFileSync(join(options.repoRoot, rel), "utf8") };
  };
  const page = await get(MN.pageFile);
  const payees = await get(MN.payeesFile);
  const agencyPayees = await get(MN.agencyPayeesFile);

  const p = payeesFile.parse(JSON.parse(payees.text));
  const rows = p.rows.map((r) => {
    const [name, ...values] = r;
    if (
      typeof name !== "string" ||
      values.length !== p.years.length ||
      values.some((v) => typeof v !== "number")
    )
      throw new Error(`Malformed payee row: ${JSON.stringify(r).slice(0, 80)}`);
    return { name, dollars: values as number[] };
  });
  const ap = agencyPayeesFile.parse(JSON.parse(agencyPayees.text));
  return {
    page: parsePageData(page.text),
    payeeYears: p.years,
    payees: rows,
    agencyPayees2026: new Map(
      Object.entries(ap).map(([agency, list]) => [
        agency,
        list.map(([name, dollars]) => ({ name, dollars })),
      ]),
    ),
    files: {
      page: { url: page.url, sha256: page.sha256 },
      payees: { url: payees.url, sha256: payees.sha256 },
      agencyPayees: { url: agencyPayees.url, sha256: agencyPayees.sha256 },
    },
  };
}
