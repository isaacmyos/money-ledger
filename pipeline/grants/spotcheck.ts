// Subaward spot check: npx tsx pipeline/grants/spotcheck.ts [--offline]
// For two states and one federal fiscal year, lists every grant subaward the state's figure
// selects, one by one (spending_by_award, a different endpoint from the sums), and compares:
// - the API's own sum for the year (spending_over_time, what data/grants/ shows);
// - the sum of the listed subawards;
// - the sum of every subrecipient row (spending_by_category/recipient, every page);
// - how much of the listed money has one of the state's own agencies as the prime (a prime UEI
//   among the state-government recipients located in the state, from the prime-award search).
// Prints a Markdown table for docs/grants-method.md. Requests are cached like the pipeline's, with
// their own manifest (data/raw-manifests/grants-spotcheck.json).
import { z } from "zod";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { parseJsonText } from "../../shared/read-json.ts";
import {
  AWARD_URL,
  CATEGORY_RECIPIENT_URL,
  GRANT_TYPES,
  OVER_TIME_URL,
  RAW_REL_DIR,
  ROOT,
  STATE_GOVERNMENT_TAG,
  periodOf,
} from "./config.ts";
import { type RecordedContext, recordedRequest } from "../lib/fetch/index.ts";
import { join } from "node:path";
import { dollarsToCents } from "../lib/money.ts";
import { isMain } from "../lib/cli.ts";

const MANIFEST = join(ROOT, "data", "raw-manifests", "grants-spotcheck.json");
const CHECKS = [
  { postal: "VT", fy: 2025 },
  { postal: "MN", fy: 2025 },
] as const;

const filters = (postal: string, fy: number) => ({
  award_type_codes: GRANT_TYPES,
  time_period: [periodOf(fy)],
  recipient_type_names: [STATE_GOVERNMENT_TAG],
  recipient_locations: [{ country: "USA", state: postal }],
});

const fmt = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;

async function pages<T>(
  ctx: RecordedContext,
  url: string,
  body: (page: number) => object,
  label: string,
  schema: z.ZodType<{ results: T[]; page_metadata: { hasNext: boolean } }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const parsed = schema.parse(
      parseJsonText(await recordedRequest(ctx, url, body(page), `${label}, page ${page}`), label),
    );
    out.push(...parsed.results);
    if (!parsed.page_metadata.hasNext) return out;
  }
}

async function main(): Promise<void> {
  const ctx: RecordedContext = {
    repoRoot: ROOT,
    rawDir: RAW_REL_DIR,
    manifest: readManifest(MANIFEST, "grants-spotcheck"),
    today: new Date().toISOString().slice(0, 10),
    offline: process.argv.includes("--offline"),
    used: new Set(),
  };
  const lines = [
    "| State, year | API sum by year | Listed one by one | Subrecipient rows, every page | Listed with the state's own agencies as prime |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for (const { postal, fy } of CHECKS) {
    const f = filters(postal, fy);
    const overTime = z
      .object({ results: z.array(z.object({ aggregated_amount: z.number() })) })
      .parse(
        parseJsonText(
          await recordedRequest(
            ctx,
            OVER_TIME_URL,
            { group: "fiscal_year", spending_level: "subawards", filters: f },
            `${postal} FY${fy} subawards, one year`,
          ),
          "over time",
        ),
      );
    const apiSum = overTime.results.reduce((s, r) => s + dollarsToCents(r.aggregated_amount), 0);
    const listed = await pages(
      ctx,
      AWARD_URL,
      (page) => ({
        spending_level: "subawards",
        limit: 100,
        page,
        fields: [
          "Sub-Award ID",
          "Sub-Award Amount",
          "Prime Award Recipient UEI",
          "Prime Recipient Name",
        ],
        filters: f,
        sort: "Sub-Award ID",
        order: "asc",
      }),
      `${postal} FY${fy} subawards listed`,
      z.object({
        results: z.array(
          z.object({
            "Sub-Award Amount": z.number().nullable(),
            "Prime Award Recipient UEI": z.string().nullable(),
          }),
        ),
        page_metadata: z.object({ hasNext: z.boolean() }),
      }),
    );
    const listedSum = listed.reduce((s, r) => s + dollarsToCents(r["Sub-Award Amount"] ?? 0), 0);
    const category = await pages(
      ctx,
      CATEGORY_RECIPIENT_URL,
      (page) => ({ spending_level: "subawards", limit: 100, page, filters: f }),
      `${postal} FY${fy} subrecipients, every page`,
      z.object({
        results: z.array(z.object({ amount: z.number() })),
        page_metadata: z.object({ hasNext: z.boolean() }),
      }),
    );
    const categorySum = category.reduce((s, r) => s + dollarsToCents(r.amount), 0);
    // The state's own agencies: prime grant recipients with the state-government tag located in
    // the state, over the years their grants could pass money on in.
    const primes = await pages(
      ctx,
      CATEGORY_RECIPIENT_URL,
      (page) => ({
        limit: 100,
        page,
        filters: {
          award_type_codes: GRANT_TYPES,
          time_period: [{ start_date: "2015-10-01", end_date: periodOf(fy).end_date }],
          recipient_type_names: [STATE_GOVERNMENT_TAG],
          recipient_locations: [{ country: "USA", state: postal }],
        },
      }),
      `${postal} state-government prime grant recipients`,
      z.object({
        results: z.array(z.object({ uei: z.string().nullable() })),
        page_metadata: z.object({ hasNext: z.boolean() }),
      }),
    );
    const own = new Set(primes.flatMap((p) => (p.uei ? [p.uei] : [])));
    const ownSum = listed
      .filter((r) => own.has(r["Prime Award Recipient UEI"] ?? ""))
      .reduce((s, r) => s + dollarsToCents(r["Sub-Award Amount"] ?? 0), 0);
    lines.push(
      `| ${postal}, federal ${fy} | ${fmt(apiSum)} | ${fmt(listedSum)} (${listed.length.toLocaleString("en-US")} subawards) | ${fmt(categorySum)} (${category.length.toLocaleString("en-US")} rows) | ${fmt(ownSum)} (${((ownSum / listedSum) * 100).toFixed(1)}%) |`,
    );
  }
  await writeJsonIfChanged(MANIFEST, sortedManifest(ctx.manifest));
  console.log(lines.join("\n"));
}

if (isMain(import.meta)) await main();
